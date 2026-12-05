import { randomBytes } from 'crypto'
import type { Payload } from 'payload'
import { ACADEMIC_CLASSES } from '@/collections/QuestionPapers'
import type { AuthUserRecord } from '@/lib/api'
import { gradeOnlineAnswers, paperQuestions } from '@/lib/onlineGrading'
import { BOARDS, isBoard, paperFits, sameClass, type StudentPlace } from '@/lib/syllabus'
import { extractRelationId, parsePositiveIntId } from '@/lib/studentValidation'
import { classTestLink, newOnlineCredentials } from '@/services/classTestOnlineService'
import { assertNotInLibrary, inLibrary, libraryPapers, libraryStatusOf } from '@/services/paperLibraryService'
import { pushLibraryRequest, pushPaperForReview } from '@/services/pushEvents'
import { assignedTo, loadPaper, needsApproval, paperInstructions, paperMeta, sanitizeSections } from '@/services/questionPaperService'
import { ServiceError } from '@/services/studentService'
import { chapterIdsOf, chapterNames, checkSyllabus } from '@/services/syllabusService'
import { findTeacherProfileForUser } from '@/services/teacherAllocationService'
import { createWork, percentageOf } from '@/services/teachingService'

const bad = (field: string, message: string) => new ServiceError(message, 400, [{ field, message }])

async function myStudents(payload: Payload, user: AuthUserRecord) {
  const profile = await findTeacherProfileForUser(payload, user.id)
  if (!profile) return []
  const res = await (payload as any).find({ collection: 'teacher-allocations', where: { teacher: { equals: profile.id } }, limit: 500, depth: 1, overrideAccess: true })
  return res.docs as Record<string, any>[]
}

async function findAll(payload: Payload, collection: string, where: Record<string, any>) {
  const res = await (payload as any).find({ collection, where, sort: '-createdAt', limit: 2000, depth: 0, overrideAccess: true })
  return res.docs as Record<string, any>[]
}

const isLive = (a: Record<string, any>) => a.status === 'accepted' || a.status === 'active'
const placeOf = (a: Record<string, any>): StudentPlace => ({ studentClass: String(a.student?.studentClass ?? ''), subject: String(a.subject ?? ''), board: String(a.student?.board ?? '') })
const isOwner = (paper: Record<string, any>, user: AuthUserRecord) => extractRelationId(paper.ownerTeacher) === Number(user.id)
const approvalNeeded = (paper: Record<string, any>) => needsApproval(paper as { testCategory: string; testType?: string | null })

/* ------------------------------ The teacher's own papers ------------------------------ */

/** A paper with recorded marks or booked check-ups is fixed, so old results stay true to it. */
async function isUsed(payload: Payload, paperId: number) {
  const counts = await Promise.all(
    ['allocation-work', 'enquiry-tests'].map((collection) => (payload as any).count({ collection, where: { questionPaper: { equals: paperId } }, overrideAccess: true })),
  )
  return counts.some((c: any) => c.totalDocs > 0)
}

async function ownPaper(payload: Payload, user: AuthUserRecord, id: number) {
  const paper = await loadPaper(payload, id)
  if (!isOwner(paper, user)) throw new ServiceError('Question paper not found.', 404)
  if (await isUsed(payload, id)) throw new ServiceError('This paper is already used in a test, so it cannot be changed. Make a copy instead.', 409)
  return paper
}

/** `submit: true` finishes the paper. The server decides whether it is ready or needs approval first. */
function paperData(body: Record<string, unknown>, user: AuthUserRecord, existing?: Record<string, any>) {
  const pick = (key: string) => (body[key] !== undefined ? body[key] : existing?.[key])
  const title = String(pick('title') || '').trim().slice(0, 160)
  if (!title) throw bad('title', 'Paper title is required.')
  if ((body.testCategory ?? existing?.testCategory) === 'growth_checkup') throw new ServiceError('Growth Check-up papers are made by the Assessment Manager.', 403, [{ field: 'testCategory', message: 'Teachers write academic papers only.' }])
  const meta = paperMeta({ ...body, testCategory: 'academic' }, existing)
  const studentClass = String(pick('studentClass') || '').trim()
  if (!(ACADEMIC_CLASSES as readonly string[]).includes(studentClass)) throw bad('studentClass', 'Choose the class (UKG to Class 10).')
  const sections = sanitizeSections(pick('sections'), meta.testCategory)
  const submit = body.submit === true
  const questions = paperQuestions(sections)
  if (submit && !questions.length) throw bad('sections', 'Write at least one question.')
  const marks = questions.reduce((sum, q) => sum + q.marks, 0)
  const mode = String(pick('mode') || 'both')
  return {
    ...meta,
    chapters: meta.chapters ?? chapterIdsOf(existing ?? {}),
    title,
    studentClass,
    sections,
    mode: ['both', 'physical', 'digital'].includes(mode) ? mode : 'both',
    durationMinutes: Math.min(240, Math.max(5, Number(pick('durationMinutes') || 45))),
    totalMarks: Math.min(500, Math.max(1, Number(pick('totalMarks') || marks || 1))),
    instructions: paperInstructions(pick('instructions')),
    status: !submit ? 'draft' : needsApproval(meta) ? 'pending_review' : 'published',
    reviewNote: '',
    reviewedBy: null,
    reviewedAt: null,
    // A changed paper has to be offered to the library again.
    libraryStatus: 'none',
    libraryNote: '',
    ownerTeacher: user.id,
  }
}

const shortPaper = (doc: Record<string, any>) => ({ id: doc.id, code: doc.code, title: doc.title, status: doc.status, testCategory: doc.testCategory, testType: doc.testType ?? null })

export async function createMyPaper(payload: Payload, user: AuthUserRecord, body: Record<string, unknown>) {
  const data = paperData(body, user)
  await checkSyllabus(payload, data, body.submit === true)
  const doc = await (payload as any).create({
    collection: 'question-papers',
    data: { ...data, code: `T${user.id}-${randomBytes(3).toString('hex').toUpperCase()}`, createdBy: user.id, assignedTeachers: [user.id] },
    overrideAccess: true,
  })
  if (doc.status === 'pending_review') pushPaperForReview(payload, doc)
  return shortPaper(doc)
}

export async function updateMyPaper(payload: Payload, user: AuthUserRecord, id: number, body: Record<string, unknown>) {
  const existing = await ownPaper(payload, user, id)
  const data = paperData(body, user, existing)
  await checkSyllabus(payload, data, body.submit === true)
  const doc = await (payload as any).update({ collection: 'question-papers', id, data, overrideAccess: true })
  if (doc.status === 'pending_review') pushPaperForReview(payload, { ...doc, reviewedAt: doc.updatedAt })
  return shortPaper(doc)
}

export async function deleteMyPaper(payload: Payload, user: AuthUserRecord, id: number) {
  await ownPaper(payload, user, id)
  await (payload as any).delete({ collection: 'question-papers', id, overrideAccess: true })
  return { id }
}

/** The teacher offers one of their ready papers to the shared library; the manager decides. */
export async function sendToLibrary(payload: Payload, user: AuthUserRecord, id: number) {
  const paper = await loadPaper(payload, id)
  if (!isOwner(paper, user)) throw new ServiceError('Question paper not found.', 404)
  if (paper.testCategory !== 'academic' || paper.status !== 'published') throw new ServiceError('Finish the paper (and get it approved if needed) before sending it to the library.', 409)
  const current = libraryStatusOf(paper)
  if (current === 'requested' || current === 'shared') throw new ServiceError(current === 'shared' ? 'This paper is already in the library.' : 'This paper is already waiting for the Assessment Manager.', 409)
  await checkSyllabus(payload, paper, true)
  await assertNotInLibrary(payload, paper)
  const doc = await (payload as any).update({ collection: 'question-papers', id, data: { libraryStatus: 'requested', libraryNote: '' }, overrideAccess: true })
  pushLibraryRequest(payload, doc)
  return { ...shortPaper(doc), libraryStatus: 'requested' }
}

/** The teacher records the school board of their own student, so the right papers are shown. */
export async function setStudentBoard(payload: Payload, user: AuthUserRecord, body: Record<string, unknown>) {
  const allocationId = parsePositiveIntId(String(body.allocationId))
  const allocation = (await myStudents(payload, user)).find((a) => a.id === allocationId)
  if (!allocation) throw new ServiceError('Student not found.', 404)
  if (!isLive(allocation)) throw new ServiceError('The board can be set only for accepted or active students.', 409)
  if (!isBoard(body.board)) throw bad('board', `Choose the board (${BOARDS.join(', ')}).`)
  await (payload as any).update({ collection: 'students', id: extractRelationId(allocation.student), data: { board: body.board }, overrideAccess: true })
  return { allocationId, board: body.board }
}

/** The teacher's own papers, the ones given to them, and library papers that suit their students. */
export async function listMyPapers(payload: Payload, user: AuthUserRecord, baseUrl: string) {
  const direct = await findAll(payload, 'question-papers', {
    or: [{ ownerTeacher: { equals: user.id } }, { and: [{ status: { equals: 'published' } }, { assignedTeachers: { in: [user.id] } }] }],
  })
  const allocations = await myStudents(payload, user)
  const live = allocations.filter(isLive)
  const classes = ACADEMIC_CLASSES.filter((c) => live.some((a) => sameClass(c, a.student?.studentClass)))
  const library = (await libraryPapers(payload, [...classes])).filter((p) => !direct.some((d) => d.id === p.id) && live.some((a) => paperFits(p, placeOf(a))))
  const papers = [...direct, ...library]
  const chaptersOf = await chapterNames(payload, papers)
  const byId = new Map(allocations.map((a) => [a.id as number, a]))
  const students = allocations.map((a) => ({
    allocationId: a.id as number,
    name: String(a.student?.name ?? 'Student'),
    studentClass: String(a.student?.studentClass ?? ''),
    subject: String(a.subject ?? ''),
    board: String(a.student?.board ?? ''),
    canRecord: isLive(a),
  }))

  const ids = papers.map((p) => p.id)
  const work = ids.length && allocations.length
    ? await findAll(payload, 'allocation-work', { and: [{ questionPaper: { in: ids } }, { allocation: { in: allocations.map((a) => a.id) } }] })
    : []
  const own = papers.filter((p) => isOwner(p, user)).map((p) => p.id)
  const everyUse = own.length
    ? (await Promise.all(['allocation-work', 'enquiry-tests'].map((collection) => findAll(payload, collection, { questionPaper: { in: own } })))).flat()
    : []
  const used = new Set(everyUse.map((w) => extractRelationId(w.questionPaper)))

  return {
    docs: papers.map((p) => ({
      id: p.id,
      code: p.code,
      title: p.title,
      testCategory: p.testCategory ?? 'growth_checkup',
      testType: p.testType ?? null,
      academicSession: p.academicSession || '',
      studentClass: p.studentClass,
      board: p.board || '',
      chapters: chaptersOf(p),
      subject: p.subject || '',
      topic: p.topic || '',
      mode: p.mode,
      status: p.status,
      mine: isOwner(p, user),
      assigned: assignedTo(p, user),
      inLibrary: inLibrary(p),
      libraryStatus: libraryStatusOf(p),
      libraryNote: p.libraryNote || '',
      fits: live.filter((a) => p.testCategory === 'academic' && paperFits(p, placeOf(a))).map((a) => a.id as number),
      locked: used.has(p.id),
      needsApproval: approvalNeeded(p),
      reviewNote: p.reviewNote || '',
      durationMinutes: p.durationMinutes,
      totalMarks: p.totalMarks,
      instructions: p.instructions || '',
      sections: p.sections || [],
      records: work
        .filter((w) => extractRelationId(w.questionPaper) === p.id && byId.has(extractRelationId(w.allocation) as number))
        .map((w) => {
          const student = byId.get(extractRelationId(w.allocation) as number)!.student ?? {}
          return {
            id: w.id,
            allocationId: extractRelationId(w.allocation),
            testDate: w.dueDate ?? null,
            status: w.status,
            marks: w.marks ?? null,
            maxMarks: w.maxMarks ?? null,
            percentage: percentageOf(w.marks, w.maxMarks),
            online: w.onlineToken ? { ...classTestLink(w, student, p, baseUrl), submitted: Boolean(w.answers) } : null,
          }
        }),
    })),
    students: students.filter((s) => s.canRecord || work.some((w) => extractRelationId(w.allocation) === s.allocationId)),
  }
}

/** Online tests are marked by the server, so every objective question needs its correct answer. */
function assertCanGoOnline(paper: Record<string, any>) {
  if (paper.testCategory !== 'academic') throw bad('mode', 'A Growth Check-up goes online through its booking. Here it can only be taken on paper.')
  const questions = paperQuestions(paper.sections)
  if (!questions.length) throw bad('mode', 'This paper has no questions.')
  const missing = questions.findIndex((q) => !q.subjective && !q.question.correctOptions?.length)
  if (missing >= 0) throw bad('mode', `Question ${missing + 1} has no correct answer marked, so the paper cannot be taken online.`)
}

/**
 * Records a class test from a paper for some of the teacher's own students. `mode: 'online'` gives each
 * student a link and PIN that opens at `scheduledAt`; otherwise the teacher enters the marks later.
 */
export async function conductPaper(payload: Payload, user: AuthUserRecord, paperId: number, body: Record<string, unknown>) {
  const paper = await loadPaper(payload, paperId)
  const mine = await myStudents(payload, user)
  // Own and assigned papers go to any own student; a library paper only to students it suits.
  const direct = assignedTo(paper, user)
  if (!direct && !(inLibrary(paper) && mine.some((a) => isLive(a) && paperFits(paper, placeOf(a))))) throw new ServiceError('Question paper not found.', 404)
  const ids = Array.isArray(body.allocationIds) ? [...new Set(body.allocationIds.map((v) => parsePositiveIntId(String(v))))] : []
  if (!ids.length || ids.length > 100 || ids.some((v) => !v)) throw bad('allocationIds', 'Choose at least one student.')

  const online = body.mode === 'online'
  let scheduledAt: string | null = null
  if (online) {
    assertCanGoOnline(paper)
    const at = typeof body.scheduledAt === 'string' ? new Date(body.scheduledAt) : null
    if (!at || Number.isNaN(at.getTime())) throw bad('scheduledAt', 'Choose the date and time of the online test.')
    if (at.getTime() + paper.durationMinutes * 60000 < Date.now()) throw bad('scheduledAt', 'This test time is already over.')
    scheduledAt = at.toISOString()
  }

  const chosen = ids.map((id) => mine.find((a) => a.id === id))
  if (chosen.some((a) => !a)) throw new ServiceError('Student not found.', 404)
  if (chosen.some((a) => !isLive(a!))) throw new ServiceError('Tests can be recorded only for accepted or active students.', 409)
  if (!direct) {
    const other = chosen.find((a) => !paperFits(paper, placeOf(a!)))
    if (other) throw new ServiceError(`This library paper is not for the class, subject and board of ${other.student?.name ?? 'this student'}.`, 409, [{ field: 'allocationIds', message: 'Paper does not suit this student.' }])
  }
  if (online) {
    const noPhone = chosen.find((a) => !a!.student?.phoneNumber)
    if (noPhone) throw bad('allocationIds', `${noPhone.student?.name ?? 'A student'} has no mobile number, so cannot take an online test.`)
  }

  const pending = await findAll(payload, 'allocation-work', { and: [{ questionPaper: { equals: paperId } }, { allocation: { in: ids } }, { status: { equals: 'assigned' } }] })
  const already = new Set(pending.map((w) => extractRelationId(w.allocation)))
  const period = paper.testType === 'weekly' || paper.testType === 'monthly' ? paper.testType : 'other'
  const testDate = scheduledAt ? new Date(scheduledAt).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) : (body.testDate ?? null)
  const questionMarks = gradeOnlineAnswers(paper.sections, {}).maxScore

  let created = 0
  for (const id of ids as number[]) {
    if (already.has(id)) continue
    const work = await createWork(payload, user, id, {
      kind: 'test',
      period,
      title: String(paper.title).slice(0, 200),
      description: `Question paper ${paper.code}`,
      dueDate: testDate,
      maxMarks: online ? Math.max(1, questionMarks) : paper.totalMarks,
    })
    await (payload as any).update({
      collection: 'allocation-work',
      id: work.id,
      data: { questionPaper: paperId, ...(online ? { ...newOnlineCredentials(), scheduledAt } : {}) },
      overrideAccess: true,
    })
    created += 1
  }
  return { created, skipped: ids.length - created }
}

/* ------------------------------ Online answers and history ------------------------------ */

async function ownOnlineRecord(payload: Payload, user: AuthUserRecord, workId: number) {
  const work = (await (payload as any).findByID({ collection: 'allocation-work', id: workId, depth: 0, disableErrors: true, overrideAccess: true })) as Record<string, any> | null
  const allocation = work ? (await myStudents(payload, user)).find((a) => a.id === extractRelationId(work.allocation)) : undefined
  if (!work || !allocation) throw new ServiceError('Test record not found.', 404)
  if (!work.onlineToken || !work.answers) throw new ServiceError('The student has not submitted this test online.', 409)
  return { work, allocation, paper: await loadPaper(payload, extractRelationId(work.questionPaper) as number) }
}

const recordView = (work: Record<string, any>, allocation: Record<string, any>, paper: Record<string, any>) => ({
  id: work.id,
  allocationId: allocation.id,
  studentName: allocation.student?.name ?? 'Student',
  title: work.title,
  status: work.status,
  submittedAt: work.submittedAt ?? null,
  objectiveScore: work.objectiveScore ?? 0,
  subjectiveMarks: work.subjectiveMarks ?? {},
  marks: work.marks ?? null,
  maxMarks: work.maxMarks ?? null,
  percentage: percentageOf(work.marks, work.maxMarks),
  feedback: work.feedback ?? '',
  canMark: isLive(allocation),
  answers: work.answers,
  sections: paper.sections ?? [],
})

export async function getOnlineRecord(payload: Payload, user: AuthUserRecord, workId: number) {
  const { work, allocation, paper } = await ownOnlineRecord(payload, user, workId)
  return recordView(work, allocation, paper)
}

/** The teacher marks the written answers; the total is the automatic marks plus these. */
export async function markOnlineRecord(payload: Payload, user: AuthUserRecord, workId: number, body: Record<string, unknown>) {
  const { work, allocation, paper } = await ownOnlineRecord(payload, user, workId)
  if (!isLive(allocation)) throw new ServiceError('Marks can be saved only for accepted or active students.', 409)
  const written = paperQuestions(paper.sections).filter((q) => q.subjective)
  if (!written.length) throw new ServiceError('This test was marked automatically.', 409)
  const raw = body.subjectiveMarks && typeof body.subjectiveMarks === 'object' ? (body.subjectiveMarks as Record<string, unknown>) : {}
  const subjectiveMarks: Record<string, number> = {}
  for (const q of written) {
    const value = raw[q.key]
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > q.marks) throw bad(q.key, `Give marks between 0 and ${q.marks} for every written answer.`)
    subjectiveMarks[q.key] = value
  }
  const total = Number((Number(work.objectiveScore || 0) + Object.values(subjectiveMarks).reduce((a, b) => a + b, 0)).toFixed(2))
  const feedback = typeof body.feedback === 'string' ? body.feedback.trim().slice(0, 2000) : (work.feedback ?? '')
  const doc = await (payload as any).update({
    collection: 'allocation-work',
    id: workId,
    data: { subjectiveMarks, marks: total, status: 'graded', feedback, gradedAt: new Date().toISOString() },
    overrideAccess: true,
  })
  return recordView(doc, allocation, paper)
}

const average = (values: number[]) => (values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10 : null)
const scoresOf = (rows: { percentage: number | null }[]) => rows.map((r) => r.percentage).filter((n): n is number => n !== null)

function groupBy<T extends { percentage: number | null }>(rows: T[], key: (row: T) => string) {
  const groups = new Map<string, T[]>()
  for (const row of rows) groups.set(key(row), [...(groups.get(key(row)) ?? []), row])
  return [...groups].map(([name, list]) => ({ name, tests: list.length, marked: scoresOf(list).length, average: average(scoresOf(list)) }))
}

/** Every class test of the teacher's students, newest first, with subject-wise and type-wise averages. */
export async function testHistory(payload: Payload, user: AuthUserRecord, sp: URLSearchParams) {
  const mine = await myStudents(payload, user)
  const students = mine.map((a) => ({ allocationId: a.id as number, name: String(a.student?.name ?? 'Student'), studentClass: String(a.student?.studentClass ?? ''), subject: String(a.subject ?? '') }))
  const wanted = parsePositiveIntId(sp.get('allocationId') ?? '')
  if (wanted && !mine.some((a) => a.id === wanted)) throw new ServiceError('Student not found.', 404)
  const ids = wanted ? [wanted] : mine.map((a) => a.id)
  const work = ids.length ? await findAll(payload, 'allocation-work', { and: [{ allocation: { in: ids } }, { kind: { equals: 'test' } }] }) : []
  const paperIds = [...new Set(work.map((w) => extractRelationId(w.questionPaper)).filter(Boolean))]
  const papers = new Map<unknown, Record<string, any>>(
    paperIds.length ? (await findAll(payload, 'question-papers', { id: { in: paperIds } })).map((p) => [p.id, p]) : [],
  )

  let rows = work.map((w) => {
    const student = students.find((s) => s.allocationId === extractRelationId(w.allocation))!
    const paper = papers.get(extractRelationId(w.questionPaper))
    return {
      id: w.id,
      allocationId: student.allocationId,
      studentName: student.name,
      studentClass: student.studentClass,
      subject: String(paper?.subject || student.subject || 'Other'),
      testType: String(paper?.testType || w.period || 'other'),
      title: String(w.title),
      paperCode: paper?.code ?? null,
      testDate: (w.dueDate ?? null) as string | null,
      status: String(w.status),
      marks: w.marks ?? null,
      maxMarks: w.maxMarks ?? null,
      percentage: w.status === 'graded' ? percentageOf(w.marks, w.maxMarks) : null,
      online: Boolean(w.onlineToken),
      onlineSubmitted: Boolean(w.onlineToken && w.answers),
    }
  })
  const subjects = [...new Set(rows.map((r) => r.subject))].sort()
  const subject = sp.get('subject')?.trim()
  if (subject) rows = rows.filter((r) => r.subject === subject)
  rows.sort((a, b) => String(b.testDate ?? '').localeCompare(String(a.testDate ?? '')))

  return {
    docs: rows,
    students,
    subjects,
    summary: { tests: rows.length, marked: scoresOf(rows).length, average: average(scoresOf(rows)), bySubject: groupBy(rows, (r) => r.subject), byType: groupBy(rows, (r) => r.testType) },
  }
}
