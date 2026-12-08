/**
 * Online course collections (Course Material): a collection such as "C Language" holds lessons in order.
 * They are separate from school books. A lesson is a study note of the course track; the collection's own
 * facts (category, description, picture) live in `study-courses`, and a collection exists once it has either.
 */
import type { Payload } from 'payload'
import { ServiceError } from '@/services/studentService'
import {
  accessOf,
  assertManage,
  bad,
  byChapter,
  clean,
  denied,
  findDocs,
  isEditor,
  norm,
  serializeStudyMaterial,
  webPath,
  type Doc,
  type StudyActor,
} from '@/services/studyMaterialService'

const api = (payload: Payload) => payload as any

async function courseRows(payload: Payload): Promise<Doc[]> {
  const { docs } = await api(payload).find({ collection: 'study-courses', limit: 2000, pagination: false, depth: 0, overrideAccess: true })
  return docs as Doc[]
}

async function lessonDocs(payload: Payload): Promise<Doc[]> {
  const { docs } = await findDocs(payload, [{ track: { equals: 'course' } }], { limit: 10000, pagination: false, select: { body: false } })
  return docs
}

const lessonsOfCourse = (docs: Doc[], name: string) => docs.filter((d) => norm(d.courseName) === norm(name)).sort(byChapter)

function assertEditor(actor: StudyActor) {
  if (!isEditor(actor)) throw denied('Only Content Managers and Super Admin manage course material.')
  assertManage(actor, { track: 'course' })
}

async function skillCourseRows(payload: Payload): Promise<Doc[]> {
  try {
    const { docs } = await api(payload).find({ collection: 'skill-courses', limit: 1000, pagination: false, depth: 0, overrideAccess: true })
    return (docs as Doc[]).map((d) => ({
      id: d.id,
      title: String(d.title),
      category: String(d.category || ''),
      durationLabel: String(d.durationLabel || ''),
      salePrice: Number(d.salePrice || 0),
      status: String(d.status || 'published'),
      studyCourseName: String(d.studyCourseName || ''),
    }))
  } catch {
    return []
  }
}

function summary(name: string, row: Doc | undefined, docs: Doc[], skillRows: Doc[] = []) {
  const count = (status: string) => docs.filter((d) => d.status === status).length
  const published = count('published')
  const linkedSkillCourses = skillRows.filter((s) => s.studyCourseName && norm(s.studyCourseName) === norm(name))
  return {
    key: norm(name),
    courseName: String(row?.courseName || docs[0]?.courseName || name),
    courseCategory: String(row?.courseCategory || docs[0]?.courseCategory || 'Other'),
    thumbnail: row?.thumbnail ? String(row.thumbnail) : null,
    description: String(row?.description || ''),
    lessonCount: docs.length,
    published,
    draft: count('draft'),
    pending: count('pending_review'),
    progress: docs.length ? Math.round((published / docs.length) * 100) : 0,
    linkedSkillCourses: linkedSkillCourses.map((s) => ({ id: s.id, title: s.title, durationLabel: s.durationLabel })),
  }
}

/** Every course collection, with lesson counts, progress, and linked Course Management skill courses. */
export async function listCourses(actor: StudyActor) {
  assertEditor(actor)
  const [rows, docs, skillRows] = await Promise.all([courseRows(actor.payload), lessonDocs(actor.payload), skillCourseRows(actor.payload)])
  const names = new Map<string, string>()
  for (const r of rows) names.set(norm(r.courseName), String(r.courseName))
  for (const d of docs) if (!names.has(norm(d.courseName))) names.set(norm(d.courseName), String(d.courseName))
  const list = [...names.entries()].map(([key, name]) => summary(name, rows.find((r) => norm(r.courseName) === key), lessonsOfCourse(docs, name), skillRows))
  list.sort((a, b) => a.courseCategory.localeCompare(b.courseCategory) || a.courseName.localeCompare(b.courseName))
  return { docs: list, categories: [...new Set(list.map((c) => c.courseCategory))], skillCourses: skillRows }
}

/** One collection with its lessons in order and Course Management assignment info. */
export async function courseDetail(actor: StudyActor, sp: URLSearchParams) {
  assertEditor(actor)
  const name = clean(sp.get('courseName'), 120)
  if (!name) throw bad('courseName', 'Choose the course.')
  const [rows, docs, skillRows] = await Promise.all([courseRows(actor.payload), lessonDocs(actor.payload), skillCourseRows(actor.payload)])
  const row = rows.filter((r) => norm(r.courseName) === norm(name))
  const lessons = lessonsOfCourse(docs, name)
  if (!row.length && !lessons.length) throw new ServiceError('Course not found.', 404)
  const courseSummary = summary(name, row[0], lessons, skillRows)
  return {
    course: courseSummary,
    lessons: lessons.map((d, i) => ({ ...serializeStudyMaterial(d, actor), number: i + 1, path: d.status === 'published' && accessOf(d) === 'public' ? webPath(d) : '' })),
    totals: { lessons: lessons.length, published: lessons.filter((d) => d.status === 'published').length },
    skillCourses: skillRows,
    linkedSkillCourseIds: courseSummary.linkedSkillCourses.map((s: any) => s.id),
  }
}

/** Connects/assigns a Content Manager StudyCourse collection to selected Course Management SkillCourses. */
export async function assignCourseToSkillCourses(actor: StudyActor, body: Doc) {
  assertEditor(actor)
  const name = clean(body.courseName, 120)
  if (!name) throw bad('courseName', 'Course name is required.')
  const ids = Array.isArray(body.skillCourseIds)
    ? body.skillCourseIds.map(Number).filter((n) => Number.isInteger(n) && n > 0)
    : []
  const wanted = new Set(ids)
  const allSkill = await skillCourseRows(actor.payload)

  for (const sc of allSkill) {
    const isCurrentlyLinked = sc.studyCourseName && norm(sc.studyCourseName) === norm(name)
    const shouldBeLinked = wanted.has(Number(sc.id))
    if (shouldBeLinked && !isCurrentlyLinked) {
      await api(actor.payload).update({ collection: 'skill-courses', id: sc.id, data: { studyCourseName: name }, depth: 0, overrideAccess: true })
    } else if (!shouldBeLinked && isCurrentlyLinked) {
      await api(actor.payload).update({ collection: 'skill-courses', id: sc.id, data: { studyCourseName: '' }, depth: 0, overrideAccess: true })
    }
  }
  return { courseName: name, linkedCount: wanted.size }
}

const checkPicture = (v: unknown) => {
  const url = String(v ?? '').trim()
  if (url && (url.length > 600 || !/^(https:\/\/|\/)/.test(url))) throw bad('thumbnail', 'Upload a picture or give a https link.')
  return url || null
}

/**
 * Creates a collection (`create: true`, needs category and name) or changes the description and picture of one.
 * Only the fields that are sent change; an empty value clears it.
 */
export async function saveCourse(actor: StudyActor, body: Doc) {
  assertEditor(actor)
  const name = clean(body.courseName, 120)
  if (!name) throw bad('courseName', 'Course name is required.')
  const data: Doc = {}
  if (body.thumbnail !== undefined) data.thumbnail = checkPicture(body.thumbnail)
  if (body.description !== undefined) {
    const text = String(body.description ?? '').trim()
    if (text.length > 400) throw bad('description', 'The description can have 400 letters at most.')
    data.description = text || null
  }
  const [rows, docs] = await Promise.all([courseRows(actor.payload), lessonDocs(actor.payload)])
  const same = rows.filter((r) => norm(r.courseName) === norm(name))
  const lessons = lessonsOfCourse(docs, name)

  if (body.create) {
    const category = clean(body.courseCategory, 80)
    if (!category) throw bad('courseCategory', 'Course category is required, for example Coding.')
    if (same.length || lessons.length) throw new ServiceError('A course with this name already exists.', 409, [{ field: 'courseName', message: 'This course already exists.' }])
    const created = await api(actor.payload).create({ collection: 'study-courses', data: { courseName: name, courseCategory: category, ...data }, depth: 0, overrideAccess: true })
    return { id: created.id, courseName: name }
  }

  if (!Object.keys(data).length) throw bad('description', 'Send a description or a thumbnail.')
  const [row, ...extra] = same
  if (!row && !lessons.length) throw new ServiceError('Course not found.', 404)
  for (const r of extra) await api(actor.payload).delete({ collection: 'study-courses', id: r.id, overrideAccess: true })
  if (row) await api(actor.payload).update({ collection: 'study-courses', id: row.id, data, depth: 0, overrideAccess: true })
  else await api(actor.payload).create({ collection: 'study-courses', data: { courseName: name, courseCategory: String(lessons[0].courseCategory || 'Other'), ...data }, depth: 0, overrideAccess: true })
  return { courseName: name }
}

/** Sets the order of the lessons of one course; every lesson must be sent once. The lesson number follows the place. */
export async function reorderCourse(actor: StudyActor, body: Doc) {
  assertEditor(actor)
  const name = clean(body.courseName, 120)
  if (!name) throw bad('courseName', 'Choose the course.')
  const wanted = Array.isArray(body.lessonIds) ? body.lessonIds.map(Number) : []
  if (!wanted.length || wanted.some((n) => !Number.isInteger(n) || n <= 0) || new Set(wanted).size !== wanted.length) throw bad('lessonIds', 'Send each lesson id once.')
  const lessons = lessonsOfCourse(await lessonDocs(actor.payload), name)
  if (wanted.length !== lessons.length || !lessons.every((d) => wanted.includes(d.id))) throw bad('lessonIds', 'Send every lesson of the course, in the new order.')
  for (const [i, id] of wanted.entries()) await api(actor.payload).update({ collection: 'study-materials', id, data: { topicOrder: i + 1, chapterNumber: i + 1 }, depth: 0, overrideAccess: true })
  return { ordered: wanted.length }
}

/** Removes an empty collection (one without lessons). */
export async function deleteCourse(actor: StudyActor, sp: URLSearchParams) {
  assertEditor(actor)
  const name = clean(sp.get('courseName'), 120)
  if (!name) throw bad('courseName', 'Choose the course.')
  const [rows, docs] = await Promise.all([courseRows(actor.payload), lessonDocs(actor.payload)])
  if (lessonsOfCourse(docs, name).length) throw new ServiceError('Delete or move the lessons of this course first.', 409)
  const same = rows.filter((r) => norm(r.courseName) === norm(name))
  if (!same.length) throw new ServiceError('Course not found.', 404)
  for (const r of same) await api(actor.payload).delete({ collection: 'study-courses', id: r.id, overrideAccess: true })
  return { deleted: true }
}
