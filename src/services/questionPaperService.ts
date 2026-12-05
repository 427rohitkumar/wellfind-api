import type { Payload } from 'payload'
import { ACADEMIC_CLASSES, paperTestCategories, paperTestTypes, type PaperTestCategory } from '@/collections/QuestionPapers'
import type { AuthUserRecord } from '@/lib/api'
import { safeHtml } from '@/lib/safeHtml'
import { userAssignedRoles } from '@/lib/permissions'
import { BOARDS, isBoard } from '@/lib/syllabus'
import { extractRelationId } from '@/lib/studentValidation'
import { assertNotInLibrary, inLibrary, libraryStatusOf } from '@/services/paperLibraryService'
import { pushLibraryReviewed, pushPaperReviewed, pushPaperShared } from '@/services/pushEvents'
import { ServiceError } from '@/services/studentService'
import { chapterInput, chapterNames } from '@/services/syllabusService'

const bad = (field: string, message: string) => new ServiceError(message, 400, [{ field, message }])
const text = (v: unknown, max: number) => String(v || '').trim().slice(0, max)

export function sanitizeSections(raw: unknown, testCategory: PaperTestCategory) {
  if (!Array.isArray(raw) || raw.length === 0) throw bad('sections', 'At least one section is required.')
  return raw.map((sec: any, idx: number) => ({
    category:
      testCategory === 'growth_checkup' && ['psychology', 'interest', 'creativity', 'academic'].includes(sec?.category)
        ? sec.category
        : 'academic',
    title: String(sec?.title || `Section ${idx + 1}`).trim().slice(0, 120),
    pattern: String(sec?.pattern || 'mixed').trim().slice(0, 40),
    instructions: String(sec?.instructions || '').trim().slice(0, 600),
    questions: Array.isArray(sec?.questions)
      ? sec.questions
          .filter((q: any) => String(q?.prompt || '').trim())
          .map((q: any) => ({
            prompt: safeHtml(String(q.prompt).trim().slice(0, 4000)),
            marks: Math.max(0, Number(q?.marks ?? 1)),
            questionType: q?.questionType === 'subjective' ? 'subjective' : 'objective',
            subType: String(q?.subType || q?.pattern || sec?.pattern || 'mcq').trim().slice(0, 40),
            pattern: String(q?.pattern || q?.subType || sec?.pattern || 'mcq').trim().slice(0, 40),
            options: Array.isArray(q?.options) ? q.options.map((o: any) => String(o).trim()).filter(Boolean) : [],
            correctOptions: Array.isArray(q?.correctOptions)
              ? q.correctOptions.map((c: any) => Number(c)).filter((n: number) => Number.isInteger(n) && n >= 0)
              : [],
            answerLines: Math.max(1, Math.min(20, Number(q?.answerLines ?? 3))),
            rubric: String(q?.rubric || '').trim().slice(0, 1000),
            answerKey: String(q?.answerKey || '').trim().slice(0, 500),
          }))
      : [],
  }))
}

/** Academic session runs April to March, e.g. "2026-27". */
export function currentAcademicSession(now = new Date()) {
  const year = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1
  return `${year}-${String((year + 1) % 100).padStart(2, '0')}`
}

/** The category fields of a paper after this request. Growth Check-up and academic fields never mix. */
export function paperMeta(body: Record<string, unknown>, existing?: Record<string, any>) {
  const testCategory = String(body.testCategory ?? existing?.testCategory ?? 'growth_checkup') as PaperTestCategory
  if (!(paperTestCategories as readonly string[]).includes(testCategory)) throw bad('testCategory', 'Choose Growth Check-up or Academic.')
  if (testCategory === 'growth_checkup') return { testCategory, testType: null, academicSession: '', subject: '', topic: '', board: '', chapters: [] as number[] }

  const pick = (key: string) => (body[key] !== undefined ? body[key] : existing?.[key])
  const studentClass = text(pick('studentClass'), 40)
  if (!(ACADEMIC_CLASSES as readonly string[]).includes(studentClass)) throw bad('studentClass', 'Choose one class (UKG to Class 10) for an academic paper.')
  const subject = text(pick('subject'), 60)
  if (!subject) throw bad('subject', 'Subject is required for an academic paper.')
  const testType = String(pick('testType') || 'other')
  if (!(paperTestTypes as readonly string[]).includes(testType)) throw bad('testType', 'Invalid test type.')
  const academicSession = text(pick('academicSession'), 10) || currentAcademicSession()
  if (!/^\d{4}-\d{2}$/.test(academicSession)) throw bad('academicSession', 'Write the session like 2026-27.')
  const board = text(pick('board'), 40)
  if (board && !isBoard(board)) throw bad('board', `Choose the board (${BOARDS.join(', ')}).`)
  const chapters = chapterInput(body.chapters)
  return { testCategory, testType, academicSession, subject, topic: text(pick('topic'), 120), board, ...(chapters ? { chapters } : {}) }
}

/** Teacher papers of these kinds go to the Assessment Manager before they can be used. Growth Check-up papers are only written by the manager. */
export const APPROVAL_TEST_TYPES = ['half_yearly', 'annual']
export const needsApproval = (meta: { testCategory: string; testType?: string | null }) =>
  meta.testCategory === 'academic' && APPROVAL_TEST_TYPES.includes(String(meta.testType))

export const paperInstructions = (v: unknown) => safeHtml(String(v || '').trim().slice(0, 2000))

async function namesByUser(payload: Payload, users: Record<string, any>[]) {
  const names = new Map<number, string>()
  if (!users.length) return names
  const profiles = await (payload as any).find({ collection: 'teacher-profiles', where: { user: { in: users.map((u) => u.id) } }, limit: 1000, depth: 0, overrideAccess: true })
  for (const p of profiles.docs as Record<string, any>[]) {
    const uid = extractRelationId(p.user)
    if (typeof uid === 'number' && p.name) names.set(uid, p.name)
  }
  for (const u of users) if (!names.has(u.id)) names.set(u.id, String(u.email).split('@')[0])
  return names
}

const teacherIdsOf = (doc: Record<string, any>) =>
  (Array.isArray(doc.assignedTeachers) ? doc.assignedTeachers : []).map(extractRelationId).filter((n: unknown): n is number => typeof n === 'number')

/** Adds `teachers: [{ id, name }]` so the staff screens can show who has each paper. */
export async function withTeachers(payload: Payload, docs: Record<string, any>[]) {
  const ownerOf = (d: Record<string, any>) => extractRelationId(d.ownerTeacher) as number | undefined
  const ids = [...new Set([...docs.flatMap(teacherIdsOf), ...docs.map(ownerOf).filter((n): n is number => typeof n === 'number')])]
  const users = ids.length
    ? ((await (payload as any).find({ collection: 'users', where: { id: { in: ids } }, limit: ids.length, depth: 0, overrideAccess: true })).docs as Record<string, any>[])
    : []
  const names = await namesByUser(payload, users)
  const chaptersOf = await chapterNames(payload, docs)
  return docs.map((d) => ({
    ...d,
    chapters: chaptersOf(d),
    libraryStatus: libraryStatusOf(d),
    inLibrary: inLibrary(d),
    assignedTeachers: teacherIdsOf(d),
    teachers: teacherIdsOf(d).filter((id) => names.has(id)).map((id) => ({ id, name: names.get(id) })),
    ownerTeacher: ownerOf(d) ?? null,
    owner: ownerOf(d) ? { id: ownerOf(d), name: names.get(ownerOf(d)!) ?? 'Teacher' } : null,
    needsApproval: needsApproval(d as { testCategory: string; testType?: string | null }),
  }))
}

const isActiveTeacher = (u: Record<string, any>) => u.status === 'active' && userAssignedRoles(u).includes('teacher')

/** Every active account that holds the teacher role, including multi-role accounts. */
export async function listPaperTeachers(payload: Payload) {
  const res = await (payload as any).find({
    collection: 'users',
    where: { and: [{ status: { equals: 'active' } }, { or: [{ role: { equals: 'teacher' } }, { roles: { in: ['teacher'] } }] }] },
    limit: 1000,
    depth: 0,
    overrideAccess: true,
  })
  const users = (res.docs as Record<string, any>[]).filter(isActiveTeacher)
  const names = await namesByUser(payload, users)
  return users.map((u) => ({ id: u.id, email: u.email, name: names.get(u.id) as string })).sort((a, b) => a.name.localeCompare(b.name))
}

async function loadPaper(payload: Payload, id: number) {
  const doc = (await (payload as any).findByID({ collection: 'question-papers', id, depth: 0, disableErrors: true, overrideAccess: true })) as Record<string, any> | null
  if (!doc) throw new ServiceError('Question paper not found.', 404)
  return doc
}

/** Replaces the list of teachers who can use this paper. New ones are notified. */
export async function setPaperTeachers(payload: Payload, id: number, body: Record<string, unknown>) {
  const paper = await loadPaper(payload, id)
  if (!Array.isArray(body.teacherIds) || body.teacherIds.length > 500) throw bad('teacherIds', 'Choose the teachers.')
  const wanted = [...new Set(body.teacherIds.map(Number))]
  if (wanted.some((n) => !Number.isInteger(n) || n <= 0)) throw bad('teacherIds', 'Invalid teacher.')
  if (wanted.length && paper.status !== 'published') throw bad('status', 'Publish the paper before assigning it to teachers.')
  if (wanted.length) {
    const found = await (payload as any).find({ collection: 'users', where: { id: { in: wanted } }, limit: wanted.length, depth: 0, overrideAccess: true })
    if ((found.docs as Record<string, any>[]).filter(isActiveTeacher).length !== wanted.length) throw bad('teacherIds', 'Only active teacher accounts can be chosen.')
  }
  const before = teacherIdsOf(paper)
  const doc = await (payload as any).update({ collection: 'question-papers', id, data: { assignedTeachers: wanted }, depth: 0, overrideAccess: true })
  for (const userId of wanted.filter((n) => !before.includes(n))) pushPaperShared(payload, userId, { id, title: paper.title, studentClass: paper.studentClass })
  return (await withTeachers(payload, [doc]))[0]
}

/** The Assessment Manager approves or sends back a teacher paper that is waiting for review. */
export async function reviewPaper(payload: Payload, id: number, body: Record<string, unknown>, reviewer: AuthUserRecord) {
  const paper = await loadPaper(payload, id)
  const action = String(body.action)
  if (action !== 'approve' && action !== 'reject') throw bad('action', "action must be 'approve' or 'reject'.")
  if (paper.status !== 'pending_review') throw new ServiceError('This paper is not waiting for approval.', 409)
  const note = text(body.note, 1000)
  if (action === 'reject' && !note) throw bad('note', 'Write what the teacher has to change.')
  const doc = await (payload as any).update({
    collection: 'question-papers',
    id,
    data: { status: action === 'approve' ? 'published' : 'rejected', reviewNote: note, reviewedBy: reviewer.id, reviewedAt: new Date().toISOString() },
    depth: 0,
    overrideAccess: true,
  })
  const owner = extractRelationId(paper.ownerTeacher)
  if (typeof owner === 'number') pushPaperReviewed(payload, owner, { id, title: paper.title, approved: action === 'approve', note })
  return (await withTeachers(payload, [doc]))[0]
}

/** The manager accepts a teacher paper into the library, declines it, or takes it out again. */
export async function reviewLibrary(payload: Payload, id: number, body: Record<string, unknown>) {
  const paper = await loadPaper(payload, id)
  const action = String(body.action)
  if (!['share', 'decline', 'remove'].includes(action)) throw bad('action', "action must be 'share', 'decline' or 'remove'.")
  const owner = extractRelationId(paper.ownerTeacher)
  if (typeof owner !== 'number') throw new ServiceError('Wellfind papers are in the library while they are published. Archive the paper to take it out.', 409)
  const current = libraryStatusOf(paper)
  if (action === 'remove' ? current !== 'shared' : current !== 'requested') throw new ServiceError(action === 'remove' ? 'This paper is not in the library.' : 'This paper was not sent to the library.', 409)
  const note = text(body.note, 1000)
  if (action !== 'share' && !note) throw bad('note', 'Write the reason for the teacher.')
  if (action === 'share') {
    if (paper.status !== 'published') throw new ServiceError('Only a published paper can enter the library.', 409)
    await assertNotInLibrary(payload, paper)
  }
  const doc = await (payload as any).update({
    collection: 'question-papers',
    id,
    data: { libraryStatus: action === 'share' ? 'shared' : 'declined', libraryNote: note },
    depth: 0,
    overrideAccess: true,
  })
  pushLibraryReviewed(payload, owner, { id, title: paper.title, shared: action === 'share', note })
  return (await withTeachers(payload, [doc]))[0]
}

export const assignedTo = (paper: Record<string, any>, user: AuthUserRecord) => paper.status === 'published' && teacherIdsOf(paper).includes(Number(user.id))

export { loadPaper }
