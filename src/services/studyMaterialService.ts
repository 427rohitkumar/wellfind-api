/**
 * Study material: school notes (board, class, subject, chapter) and online course lessons.
 * Super admin and Content Managers publish; approved teachers contribute for review.
 */
import type { Payload } from 'payload'
import {
  PUBLIC_STUDY_CLASSES,
  STUDY_BOARDS,
  STUDY_CLASSES,
  STUDY_CONTENT_TYPES,
  STUDY_STATUSES,
  STUDY_TRACKS,
  type StudyStatus,
  type StudyTrack,
} from '@/collections/StudyMaterials'
import { ACADEMIC_CLASSES } from '@/collections/QuestionPapers'
import { apiError, requireActiveUser, type AuthUserRecord } from '@/lib/api'
import { userHasRole } from '@/lib/auth'
import { can, resolveActiveRole, userAssignedRoles } from '@/lib/permissions'
import { cleanNoteHtml, hasNoteText, noteHtml, noteSlug, readVideos, youtubeId, type NoteVideo } from '@/lib/studyContent'
import { isBoard, paperFits, subjectKey } from '@/lib/syllabus'
import { extractRelationId, parsePositiveIntId } from '@/lib/studentValidation'
import { ServiceError } from '@/services/studentService'
import { addChapters, deleteChapter, listChapters, renameChapter } from '@/services/syllabusService'
import { findTeacherProfileForUser } from '@/services/teacherAllocationService'

type Doc = Record<string, any>

export interface StudyActor {
  payload: Payload
  user: AuthUserRecord & Doc
  userId: number
  activeRole: string
  isSuperAdmin: boolean
  isContentManager: boolean
  isTeacher: boolean
  /** School classes a Content Manager is limited to; null means all. Courses are not limited. */
  allocatedClasses: string[] | null
}

const bad = (field: string, message: string) => new ServiceError(message, 400, [{ field, message }])
const denied = (message: string) => new ServiceError(message, 403)
const clean = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
const norm = (v: unknown) => String(v ?? '').toLowerCase().replace(/\s+/g, ' ').trim()
const relId = (v: unknown): number | null => {
  const id = Number(extractRelationId(v))
  return Number.isInteger(id) && id > 0 ? id : null
}

export async function resolveStudyActor(request: Request): Promise<{ ok: true; actor: StudyActor } | { ok: false; response: Response }> {
  const auth = await requireActiveUser(request)
  if (!auth.ok) return auth
  const user = auth.user as AuthUserRecord & Doc
  const refuse = (message: string) => ({ ok: false as const, response: apiError(message, 403) })

  const assigned = userAssignedRoles(user)
  const requestedRole = resolveActiveRole(user, request)
  const activeRole = requestedRole || String(user.role || assigned[0] || '')
  const isSuperAdmin = activeRole === 'super_admin' || (!requestedRole && assigned.includes('super_admin'))
  const isContentManager = !isSuperAdmin && can(user, 'study_materials', 'write', requestedRole)
  const isTeacher = !isSuperAdmin && !isContentManager && userHasRole(user, 'teacher') && (!requestedRole || requestedRole === 'teacher')
  if (!isSuperAdmin && !isContentManager && !isTeacher) return refuse('You do not have access to study materials.')

  if (isTeacher) {
    const profile = await findTeacherProfileForUser(auth.payload, user.id)
    if (profile?.approvalStatus !== 'approved') return refuse('Study materials open after your teacher account is approved.')
  }

  const classes = Array.isArray(user.contentClasses) ? user.contentClasses.filter((c: unknown): c is string => typeof c === 'string') : []
  return {
    ok: true,
    actor: {
      payload: auth.payload,
      user,
      userId: Number(user.id),
      activeRole,
      isSuperAdmin,
      isContentManager,
      isTeacher,
      allocatedClasses: isContentManager && classes.length ? classes : null,
    },
  }
}

const isEditor = (actor: StudyActor) => actor.isSuperAdmin || actor.isContentManager

/** May this super admin or Content Manager change material of this track and class? */
export function canManage(actor: StudyActor, doc: { track?: unknown; studentClass?: unknown }): boolean {
  if (actor.isSuperAdmin) return true
  if (!actor.isContentManager) return false
  if (doc.track === 'course' || !actor.allocatedClasses) return true
  return actor.allocatedClasses.includes(String(doc.studentClass))
}

function assertManage(actor: StudyActor, doc: { track?: unknown; studentClass?: unknown }) {
  if (!canManage(actor, doc)) throw denied(`You manage ${actor.allocatedClasses?.join(', ')} only. ${String(doc.studentClass)} is outside your classes.`)
}

const trackOf = (doc: Doc): StudyTrack => (doc.track === 'course' ? 'course' : 'school')
const statusOf = (doc: Doc): StudyStatus => ((STUDY_STATUSES as readonly string[]).includes(doc.status) ? doc.status : 'draft')

export function buildSlotKey(doc: Doc): string {
  const place =
    trackOf(doc) === 'course'
      ? ['course', norm(doc.courseName)]
      : [norm(doc.board), norm(doc.studentClass), subjectKey(doc.subject)]
  return [...place, norm(doc.chapterTitle), norm(doc.contentType)].join('::')
}

/* ------------------------------ Views ------------------------------ */

/** Everything but the note itself, for lists. */
const LIST_SELECT = { body: false } as const

function baseView(doc: Doc) {
  return {
    id: doc.id as number,
    slug: noteSlug(doc.title, doc.id),
    track: trackOf(doc),
    title: doc.title as string,
    board: (doc.board as string) || '',
    studentClass: (doc.studentClass as string) || '',
    subject: (doc.subject as string) || '',
    courseCategory: (doc.courseCategory as string) || '',
    courseName: (doc.courseName as string) || '',
    chapterNumber: (doc.chapterNumber as number) ?? null,
    chapterTitle: (doc.chapterTitle as string) || '',
    contentType: doc.contentType as string,
    summary: (doc.summary as string) || '',
    videoCount: readVideos(doc.videos).length,
    updatedAt: doc.updatedAt as string,
  }
}

const noteContent = (doc: Doc) => ({ body: noteHtml(doc.body), videos: readVideos(doc.videos) })

export function serializeStudyMaterial(doc: Doc, actor: StudyActor, full = false) {
  const status = statusOf(doc)
  const creatorId = relId(doc.createdBy)
  const mine = creatorId === actor.userId
  const manage = canManage(actor, doc)
  const ownOpen = actor.isTeacher && mine && (status === 'draft' || status === 'rejected')
  return {
    ...baseView(doc),
    chapterId: relId(doc.chapter),
    attachmentUrl: (doc.attachmentUrl as string) || '',
    status,
    mine,
    createdByName: doc.createdByName || 'Wellfind Team',
    createdByRole: doc.createdByRole || '',
    reviewedByName: doc.reviewedByName ?? null,
    reviewedAt: doc.reviewedAt ?? null,
    rejectionReason: doc.rejectionReason ?? null,
    createdAt: doc.createdAt,
    canEdit: manage || ownOpen,
    canDelete: manage || ownOpen,
    canApprove: manage && status !== 'published',
    canReject: manage && status === 'pending_review',
    canUnpublish: manage && status === 'published',
    ...(full ? noteContent(doc) : {}),
  }
}

/* ------------------------------ Reading ------------------------------ */

async function findDocs(payload: Payload, where: Doc[], extra: Doc = {}) {
  return (payload as any).find({
    collection: 'study-materials',
    where: where.length ? { and: where } : {},
    sort: '-updatedAt',
    depth: 0,
    select: LIST_SELECT,
    overrideAccess: true,
    ...extra,
  }) as Promise<{ docs: Doc[]; totalDocs: number; totalPages: number; page: number }>
}

/** What this person may see at all: teachers see published material and their own. */
function visibility(actor: StudyActor, mine: boolean): Doc[] {
  if (mine) return [{ createdBy: { equals: actor.userId } }]
  if (actor.isTeacher) return [{ or: [{ status: { equals: 'published' } }, { createdBy: { equals: actor.userId } }] }]
  return []
}

function filters(sp: URLSearchParams): Doc[] {
  const where: Doc[] = []
  const get = (key: string) => sp.get(key)?.trim() || ''
  const track = get('track')
  if (track === 'course') where.push({ track: { equals: 'course' } })
  else if (track === 'school') where.push({ track: { not_equals: 'course' } })
  for (const key of ['board', 'studentClass', 'courseCategory', 'courseName', 'contentType'] as const) {
    if (get(key)) where.push({ [key]: { equals: get(key) } })
  }
  if (get('subject')) where.push({ subject: { contains: get('subject') } })
  const search = get('search')
  if (search) where.push({ or: ['title', 'subject', 'chapterTitle', 'courseName', 'summary'].map((f) => ({ [f]: { contains: search } })) })
  return where
}

/** The class, subject and board of the teacher's current students. */
async function studentPlaces(actor: StudyActor) {
  const profile = await findTeacherProfileForUser(actor.payload, actor.userId)
  if (!profile) return []
  const res = await (actor.payload as any).find({
    collection: 'teacher-allocations',
    where: { and: [{ teacher: { equals: profile.id } }, { status: { in: ['accepted', 'active'] } }] },
    limit: 500,
    depth: 1,
    overrideAccess: true,
  })
  return (res.docs as Doc[]).map((a) => ({
    studentClass: String(a.student?.studentClass ?? ''),
    subject: String(a.subject ?? ''),
    board: String(a.student?.board ?? ''),
  }))
}

export async function listStudyMaterials(actor: StudyActor, sp: URLSearchParams) {
  const page = Math.max(1, Number(sp.get('page')) || 1)
  const limit = Math.min(200, Math.max(1, Number(sp.get('limit')) || 50))
  const scope = [...visibility(actor, sp.get('mine') === 'true'), ...filters(sp)]
  const meta = { allocatedClasses: actor.allocatedClasses, canCreateAnyClass: actor.isSuperAdmin || (actor.isContentManager && !actor.allocatedClasses) }

  if (actor.isTeacher && sp.get('forMyStudents') === 'true') {
    const places = await studentPlaces(actor)
    const res = places.length ? await findDocs(actor.payload, [...scope, { status: { equals: 'published' } }, { track: { not_equals: 'course' } }], { limit: 3000 }) : { docs: [] as Doc[] }
    const fit = res.docs.filter((d) => places.some((p) => paperFits(d, p)))
    return {
      docs: fit.slice((page - 1) * limit, page * limit).map((d) => serializeStudyMaterial(d, actor)),
      totalDocs: fit.length,
      totalPages: Math.max(1, Math.ceil(fit.length / limit)),
      page,
      studentCount: places.length,
      ...meta,
    }
  }

  const status = sp.get('status')?.trim() || ''
  const [res, counts] = await Promise.all([
    findDocs(actor.payload, status ? [...scope, { status: { equals: status } }] : scope, { page, limit }),
    Promise.all(
      STUDY_STATUSES.map(async (s) => {
        const c = await (actor.payload as any).count({ collection: 'study-materials', where: { and: [...scope, { status: { equals: s } }] }, overrideAccess: true })
        return [s, c.totalDocs as number] as const
      }),
    ),
  ])
  const statusCounts = Object.fromEntries(counts) as Record<StudyStatus, number>
  return {
    docs: res.docs.map((d) => serializeStudyMaterial(d, actor)),
    totalDocs: res.totalDocs,
    totalPages: res.totalPages,
    page: res.page,
    statusCounts: { ...statusCounts, all: counts.reduce((sum, [, n]) => sum + n, 0) },
    ...meta,
  }
}

/** Numbers for the Content Manager dashboard. */
export async function studySummary(actor: StudyActor) {
  if (!isEditor(actor)) throw denied('Only Content Managers and Super Admin can see this.')
  const { docs } = await findDocs(actor.payload, [], { limit: 10000, pagination: false })
  const tally = (list: Doc[], key: (d: Doc) => string) => {
    const map = new Map<string, { name: string; total: number; published: number }>()
    for (const d of list) {
      const name = key(d)
      const row = map.get(name) ?? { name, total: 0, published: 0 }
      row.total += 1
      if (d.status === 'published') row.published += 1
      map.set(name, row)
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
  }
  const school = docs.filter((d) => trackOf(d) === 'school')
  const courses = docs.filter((d) => trackOf(d) === 'course')
  const pending = docs.filter((d) => d.status === 'pending_review')
  return {
    total: docs.length,
    published: docs.filter((d) => d.status === 'published').length,
    drafts: docs.filter((d) => d.status === 'draft').length,
    pendingCount: pending.length,
    pending: pending.slice(0, 8).map((d) => serializeStudyMaterial(d, actor)),
    school: school.length,
    courses: courses.length,
    byBoard: tally(school, (d) => d.board || 'No board'),
    byClass: tally(school, (d) => d.studentClass || 'No class'),
    byCourse: tally(courses, (d) => d.courseName || 'No course'),
    allocatedClasses: actor.allocatedClasses,
  }
}

async function load(payload: Payload, id: number): Promise<Doc> {
  const doc = await (payload as any).findByID({ collection: 'study-materials', id, depth: 0, disableErrors: true, overrideAccess: true })
  if (!doc) throw new ServiceError('Study material not found.', 404)
  return doc as Doc
}

export async function getStudyMaterial(actor: StudyActor, id: number) {
  const doc = await load(actor.payload, id)
  // Another teacher's unpublished work is reported as missing.
  if (actor.isTeacher && doc.status !== 'published' && relId(doc.createdBy) !== actor.userId) throw new ServiceError('Study material not found.', 404)
  return serializeStudyMaterial(doc, actor, true)
}

/* ------------------------------ Writing ------------------------------ */

function videoInput(raw: unknown): NoteVideo[] {
  if (!Array.isArray(raw)) throw bad('videos', 'Videos must be a list.')
  const videos = raw.filter((v) => clean(v?.url ?? v?.videoId, 300))
  if (videos.length > 20) throw bad('videos', 'Add at most 20 videos to one note.')
  return videos.map((v, i) => {
    const videoId = youtubeId(v.url || v.videoId)
    if (!videoId) throw bad('videos', `Video ${i + 1}: paste a YouTube link.`)
    return { title: clean(v.title, 160), videoId }
  })
}

/** The stored fields after applying a request body on top of the existing note. */
function merge(existing: Doc, body: Doc): Doc {
  const pick = (key: string) => (body[key] !== undefined ? body[key] : existing[key])
  const track = (pick('track') ?? 'school') as string
  if (!(STUDY_TRACKS as readonly string[]).includes(track)) throw bad('track', 'Choose school material or online course.')
  const title = clean(pick('title'), 240)
  if (!title) throw bad('title', 'Title is required.')
  const contentType = clean(pick('contentType') ?? 'Chapter Notes', 60)
  if (!(STUDY_CONTENT_TYPES as readonly string[]).includes(contentType)) throw bad('contentType', 'Valid content type is required.')

  const rawNumber = pick('chapterNumber')
  const chapterNumber = rawNumber === undefined || rawNumber === null || rawNumber === '' ? null : Number(rawNumber)
  if (chapterNumber !== null && (!Number.isInteger(chapterNumber) || chapterNumber < 1)) throw bad('chapterNumber', 'Chapter or lesson number must be 1 or greater.')

  const html = body.body !== undefined ? cleanNoteHtml(body.body) : String(existing.body ?? '')
  if (html.length > 200000) throw bad('body', 'The note is too long. Split it into two notes.')
  const attachmentUrl = clean(pick('attachmentUrl'), 1000)
  if (body.attachmentUrl !== undefined && attachmentUrl && !/^https?:\/\//i.test(attachmentUrl)) throw bad('attachmentUrl', 'The link must start with http:// or https://.')

  const data: Doc = {
    track,
    title,
    contentType,
    chapterNumber,
    summary: String(pick('summary') ?? '').trim().slice(0, 2000),
    body: html,
    videos: body.videos !== undefined ? videoInput(body.videos) : readVideos(existing.videos),
    attachmentUrl,
  }

  if (track === 'course') {
    const courseCategory = clean(pick('courseCategory'), 80)
    const courseName = clean(pick('courseName'), 120)
    const chapterTitle = clean(pick('chapterTitle'), 200)
    if (!courseCategory) throw bad('courseCategory', 'Course category is required, for example Coding.')
    if (!courseName) throw bad('courseName', 'Course name is required.')
    if (!chapterTitle) throw bad('chapterTitle', 'Lesson title is required.')
    return { ...data, courseCategory, courseName, chapterTitle, board: null, studentClass: null, subject: null, chapter: null }
  }

  const board = clean(pick('board'), 40)
  const studentClass = clean(pick('studentClass'), 40)
  const subject = clean(pick('subject'), 100)
  if (!(STUDY_BOARDS as readonly string[]).includes(board)) throw bad('board', 'Valid board is required.')
  if (!(STUDY_CLASSES as readonly string[]).includes(studentClass)) throw bad('studentClass', 'Valid class is required.')
  if (!subject) throw bad('subject', 'Subject is required.')
  const chapter = body.chapterId !== undefined ? body.chapterId : relId(existing.chapter)
  return { ...data, board, studentClass, subject, chapterTitle: clean(pick('chapterTitle'), 200), chapter: chapter || null, courseCategory: null, courseName: null }
}

/** Chapter lists exist for these boards and classes; elsewhere the title is typed. */
const hasChapterList = (data: Doc) => isBoard(data.board) && (ACADEMIC_CLASSES as readonly string[]).includes(data.studentClass)

/**
 * Ties a school note to the shared chapter list, so one chapter cannot be published twice under two
 * spellings. A chosen chapter wins; a typed title is matched to the list. Publishing needs a listed chapter.
 */
async function placeChapter(payload: Payload, data: Doc, chosen: boolean, publishing: boolean): Promise<Doc> {
  if (data.track === 'course') return data
  if (!hasChapterList(data)) {
    if (!data.chapterTitle) throw bad('chapterTitle', 'Chapter title is required.')
    return { ...data, chapter: null }
  }
  const list = await listChapters(payload, new URLSearchParams({ board: data.board, studentClass: data.studentClass, subject: data.subject }))
  let match = data.chapter ? list.find((c) => c.id === Number(data.chapter)) : undefined
  if (data.chapter && !match && chosen) throw bad('chapterId', 'The chosen chapter does not belong to this board, class and subject.')
  match ??= list.find((c) => norm(c.name) === norm(data.chapterTitle))
  if (match) return { ...data, chapter: match.id, chapterTitle: match.name }
  if (!data.chapterTitle) throw bad('chapterTitle', 'Choose a chapter or write its title.')
  if (publishing) throw bad('chapterId', `"${data.chapterTitle}" is not in the chapter list of ${data.board}, ${data.studentClass}, ${data.subject}. Add it to the list or choose a chapter, then publish.`)
  return { ...data, chapter: null }
}

const TEACHER_ACTIONS: Record<string, StudyStatus> = { draft: 'draft', submit: 'pending_review' }
const EDITOR_ACTIONS: Record<string, StudyStatus> = { ...TEACHER_ACTIONS, publish: 'published', approve: 'published', reject: 'rejected' }

function nextStatus(actor: StudyActor, body: Doc, current: StudyStatus): StudyStatus {
  const action = clean(body.action, 20)
  if (action && !EDITOR_ACTIONS[action]) throw bad('action', 'Unknown action.')
  const asked = action ? EDITOR_ACTIONS[action]! : body.status !== undefined ? (clean(body.status, 20) as StudyStatus) : undefined
  if (asked && !(STUDY_STATUSES as readonly string[]).includes(asked)) throw bad('status', 'Unknown status.')
  const status = asked ?? current
  if (actor.isTeacher && status !== 'draft' && status !== 'pending_review') {
    // A rejected note being edited without a new status goes back to draft.
    if (!asked) return 'draft'
    throw denied('Only Content Managers or Super Admin can publish or reject content.')
  }
  return status
}

/** Checks that apply on submit and publish, and the fields that record the decision. */
async function settle(actor: StudyActor, data: Doc, status: StudyStatus, body: Doc, current: StudyStatus | null, id?: number): Promise<Doc> {
  if ((status === 'published' || status === 'pending_review') && !hasNoteText(noteHtml(data.body)) && !data.videos.length) {
    throw bad('body', 'Write the note or add a video before sending it.')
  }
  const slotKey = buildSlotKey(data)
  if (status === 'published') {
    const res = await findDocs(actor.payload, [{ publishedSlot: { equals: slotKey } }, ...(id ? [{ id: { not_equals: id } }] : [])], { limit: 1 })
    if (res.docs[0]) {
      throw new ServiceError(`A published ${data.contentType} for this chapter already exists: "${res.docs[0].title}". Edit that one instead.`, 409)
    }
  }
  const name = String(actor.user.fullName || actor.user.email || 'Wellfind Reviewer')
  const decided = { reviewedBy: actor.userId, reviewedByName: name, reviewedAt: new Date().toISOString() }
  const out: Doc = { ...data, status, slotKey, publishedSlot: status === 'published' ? slotKey : null }
  if (status === 'published') return { ...out, rejectionReason: null, ...(current === 'published' ? {} : decided) }
  if (status === 'rejected') {
    if (current === 'rejected' && body.action !== 'reject') return out
    const reason = String(body.rejectionReason ?? '').trim().slice(0, 1000)
    if (!reason) throw bad('rejectionReason', 'Rejection reason is required.')
    return { ...out, ...decided, rejectionReason: reason }
  }
  if (status === 'pending_review') return { ...out, rejectionReason: null }
  return out
}

export async function createStudyMaterial(actor: StudyActor, body: Doc) {
  const status = nextStatus(actor, body, 'draft')
  if (status === 'rejected') throw bad('status', 'A new note cannot start as rejected.')
  const merged = merge({}, body)
  if (actor.isTeacher && merged.track === 'course') throw denied('Online course lessons are written by the Content Manager.')
  if (actor.isContentManager) assertManage(actor, merged)
  const placed = await placeChapter(actor.payload, merged, body.chapterId !== undefined, status === 'published')
  const data = await settle(actor, placed, status, body, null)
  const created = await (actor.payload as any).create({
    collection: 'study-materials',
    data: { ...data, createdBy: actor.userId, createdByName: String(actor.user.fullName || actor.user.email || 'Wellfind User'), createdByRole: actor.activeRole },
    depth: 0,
    overrideAccess: true,
  })
  return serializeStudyMaterial(created, actor, true)
}

function assertCanChange(actor: StudyActor, doc: Doc) {
  if (!actor.isTeacher) return assertManage(actor, doc)
  if (relId(doc.createdBy) !== actor.userId) throw denied('You can change only your own study material.')
  const status = statusOf(doc)
  if (status !== 'draft' && status !== 'rejected') throw denied('Only draft or rejected notes can be changed by teachers.')
}

export async function updateStudyMaterial(actor: StudyActor, id: number, body: Doc) {
  const existing = await load(actor.payload, id)
  assertCanChange(actor, existing)
  const current = statusOf(existing)
  const status = nextStatus(actor, body, current)
  const merged = merge(existing, body)
  if (actor.isTeacher && merged.track === 'course') throw denied('Online course lessons are written by the Content Manager.')
  if (actor.isContentManager) assertManage(actor, merged)
  // Taking a note down or sending it back must work even if its chapter or text no longer passes.
  const publishing = status === 'published'
  const placed = await placeChapter(actor.payload, merged, body.chapterId !== undefined, publishing)
  const data = await settle(actor, placed, status, body, current, id)
  const updated = await (actor.payload as any).update({ collection: 'study-materials', id, data, depth: 0, overrideAccess: true })
  return serializeStudyMaterial(updated, actor, true)
}

export async function deleteStudyMaterial(actor: StudyActor, id: number) {
  const existing = await load(actor.payload, id)
  assertCanChange(actor, existing)
  await (actor.payload as any).delete({ collection: 'study-materials', id, overrideAccess: true })
  return { id }
}

/* ------------------------------ Chapters ------------------------------ */

function assertChapterAccess(actor: StudyActor, studentClass: unknown) {
  if (!isEditor(actor)) throw denied('Only Content Managers and Super Admin can change the chapter list.')
  assertManage(actor, { track: 'school', studentClass })
}

/** The chapter list is shared with the Assessment Manager's question papers. */
export const studyChapters = {
  list: (actor: StudyActor, sp: URLSearchParams) => listChapters(actor.payload, sp),
  async add(actor: StudyActor, body: Doc) {
    assertChapterAccess(actor, clean(body.studentClass, 40))
    return addChapters(actor.payload, body)
  },
  async rename(actor: StudyActor, id: number, body: Doc) {
    assertChapterAccess(actor, await chapterClass(actor.payload, id))
    return renameChapter(actor.payload, id, body)
  },
  async remove(actor: StudyActor, id: number) {
    assertChapterAccess(actor, await chapterClass(actor.payload, id))
    return deleteChapter(actor.payload, id)
  },
}

async function chapterClass(payload: Payload, id: number) {
  const doc = await (payload as any).findByID({ collection: 'syllabus-chapters', id, depth: 0, disableErrors: true, overrideAccess: true })
  if (!doc) throw new ServiceError('Chapter not found.', 404)
  return doc.studentClass as string
}

/* ------------------------------ Public website ------------------------------ */

/** Published material the website may show: Class 1 to 10 school notes and online course lessons. */
const PUBLIC_WHERE: Doc[] = [
  { status: { equals: 'published' } },
  { or: [{ track: { equals: 'course' } }, { studentClass: { in: [...PUBLIC_STUDY_CLASSES] } }] },
]

const isPublic = (doc: Doc) => doc.status === 'published' && (trackOf(doc) === 'course' || PUBLIC_STUDY_CLASSES.includes(doc.studentClass))

/** No author or reviewer names: they are personal data of staff and teachers. */
const publicItem = (doc: Doc) => ({ ...baseView(doc), publishedAt: (doc.reviewedAt as string) || (doc.createdAt as string) })

const byChapter = (a: Doc, b: Doc) =>
  (a.chapterNumber ?? 9999) - (b.chapterNumber ?? 9999) || String(a.chapterTitle).localeCompare(String(b.chapterTitle), undefined, { numeric: true }) || a.id - b.id

export async function publicList(payload: Payload, sp: URLSearchParams) {
  const subject = subjectKey(sp.get('subject'))
  const rest = new URLSearchParams(sp)
  rest.delete('subject')
  const { docs } = await findDocs(payload, [...PUBLIC_WHERE, ...filters(rest)], { limit: 5000, pagination: false })
  return { docs: docs.filter((d) => !subject || subjectKey(d.subject) === subject).sort(byChapter).map(publicItem) }
}

/** What exists, for the hub page: boards with their classes, and courses by category. */
export async function publicCatalog(payload: Payload) {
  const { docs } = await findDocs(payload, PUBLIC_WHERE, { limit: 10000, pagination: false })
  const boards = STUDY_BOARDS.map((board) => {
    const mine = docs.filter((d) => trackOf(d) === 'school' && d.board === board)
    return {
      board,
      total: mine.length,
      classes: PUBLIC_STUDY_CLASSES.map((studentClass) => {
        const notes = mine.filter((d) => d.studentClass === studentClass)
        const subjects = new Map<string, { key: string; name: string; count: number }>()
        for (const d of notes) {
          const key = subjectKey(d.subject)
          const row = subjects.get(key) ?? { key, name: String(d.subject), count: 0 }
          row.count += 1
          subjects.set(key, row)
        }
        return { studentClass, total: notes.length, subjects: [...subjects.values()].sort((a, b) => a.name.localeCompare(b.name)) }
      }).filter((c) => c.total),
    }
  }).filter((b) => b.total)

  const courses = new Map<string, { courseName: string; courseCategory: string; lessons: number }>()
  for (const d of docs.filter((x) => trackOf(x) === 'course')) {
    const row = courses.get(norm(d.courseName)) ?? { courseName: d.courseName, courseCategory: d.courseCategory || 'Other', lessons: 0 }
    row.lessons += 1
    courses.set(norm(d.courseName), row)
  }
  return {
    boards,
    courses: [...courses.values()].sort((a, b) => `${a.courseCategory} ${a.courseName}`.localeCompare(`${b.courseCategory} ${b.courseName}`)),
    total: docs.length,
  }
}

export async function publicNote(payload: Payload, rawId: string) {
  const id = parsePositiveIntId(rawId)
  const doc = id ? await load(payload, id) : null
  if (!doc || !isPublic(doc)) throw new ServiceError('Study material not found.', 404)
  const where: Doc[] =
    trackOf(doc) === 'course'
      ? [{ track: { equals: 'course' } }, { courseName: { equals: doc.courseName } }]
      : [{ track: { not_equals: 'course' } }, { board: { equals: doc.board } }, { studentClass: { equals: doc.studentClass } }]
  const { docs } = await findDocs(payload, [...PUBLIC_WHERE, ...where], { limit: 3000, pagination: false })
  const siblings = docs.filter((d) => trackOf(doc) === 'course' || subjectKey(d.subject) === subjectKey(doc.subject)).sort(byChapter)
  return { doc: { ...publicItem(doc), ...noteContent(doc) }, related: siblings.map(publicItem) }
}
