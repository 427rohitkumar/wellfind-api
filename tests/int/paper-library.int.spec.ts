import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { getPayload } from 'payload'
import config from '@/payload.config'
import { GET as staffList, POST as staffCreate } from '@/app/api/admin/question-papers/route'
import { PATCH as staffUpdate } from '@/app/api/admin/question-papers/[id]/route'
import { PUT as library } from '@/app/api/admin/question-papers/[id]/library/route'
import { GET as similar } from '@/app/api/admin/question-papers/[id]/similar/route'
import { GET as chapterList, POST as chapterAdd } from '@/app/api/admin/question-papers/chapters/route'
import { DELETE as chapterDelete, PATCH as chapterRename } from '@/app/api/admin/question-papers/chapters/[id]/route'
import { GET as myPapers, POST as createMine } from '@/app/api/teachers/me/papers/route'
import { PATCH as updateMine } from '@/app/api/teachers/me/papers/[id]/route'
import { POST as conduct } from '@/app/api/teachers/me/papers/[id]/conduct/route'
import { POST as sendToLibrary } from '@/app/api/teachers/me/papers/[id]/library/route'
import { GET as myChapters } from '@/app/api/teachers/me/syllabus-chapters/route'
import { POST as studentBoard } from '@/app/api/teachers/me/student-board/route'
import { subjectCovers } from '@/lib/syllabus'

const TAG = `${Date.now()}`
const PASSWORD = 'PaperLibraryPass123!'
// A subject of its own, so the chapter list and the library here do not touch other tests.
const SUBJECT = `Robotics ${TAG}`
let payload: any
const tok: Record<string, string> = {}
const uid: Record<string, number> = {}
const made = { enquiries: [] as number[], students: [] as number[], profiles: [] as number[], allocations: [] as number[], papers: [] as number[], chapters: [] as number[] }

const req = (who: string, method = 'GET', body?: unknown, query = '') =>
  // Staff guards read the path: staff routes need an /api/admin/question-papers URL.
  new Request(`http://localhost:3000/api/${who.startsWith('teacher') ? 'teachers/me/papers' : 'admin/question-papers'}${query}`, {
    method,
    headers: { Authorization: `Bearer ${tok[who]}`, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  })
const ctx = (id: number) => ({ params: Promise.resolve({ id: String(id) }) }) as any
const j = async (r: Response) => ({ s: r.status, b: (await r.json()) as any })

const q = (prompt: string) => ({ prompt: `${prompt} (${TAG})`, marks: 2, questionType: 'objective', options: ['Yes', 'No'], correctOptions: [0] })
const questions = (...prompts: string[]) => [{ title: 'A', questions: prompts.map(q) }]
const paper = (extra: object = {}) => ({ title: `Library paper ${TAG}`, testCategory: 'academic', testType: 'unit', board: 'CBSE', studentClass: 'Class 6', subject: SUBJECT, status: 'published', submit: true, sections: questions('one', 'two', 'three'), ...extra })

const byManager = async (body: object) => {
  const res = await j(await staffCreate(req('manager', 'POST', { code: `LIB-${TAG}-${made.papers.length}`, ...paper(body) })))
  if (res.b.data?.doc) made.papers.push(res.b.data.doc.id)
  return res
}
const byTeacher = async (body: object, who = 'teacher') => {
  const res = await j(await createMine(req(who, 'POST', paper(body))))
  if (res.b.data?.doc) made.papers.push(res.b.data.doc.id)
  return res
}
const seen = async (who = 'teacher') => (await j(await myPapers(req(who)))).b.data
const find = async (id: number, who = 'teacher') => (await seen(who)).docs.find((d: any) => d.id === id)
const take = (who: string, paperId: number, index: number) => conduct(req(who, 'POST', { allocationIds: [made.allocations[index]] }), ctx(paperId))

async function makeTeacher(key: string, index: number, manager: number) {
  const mobile = `6${index}${TAG.slice(-8)}`
  const enquiry = (await payload.create({ collection: 'teacher-enquiries', data: { fullName: `Library ${key}`, mobileNumber: mobile, email: `library-${key}-e-${TAG}@example.com`, highestQualification: 'B.Ed', teachingExperience: '2 years', primarySubject: SUBJECT, classLevel: 'Class 6', teachingLocality: 'Boring Road', preferredAvailability: 'Evenings', agreedToPolicy: true }, overrideAccess: true })).id
  made.enquiries.push(enquiry)
  const profile = (await payload.create({ collection: 'teacher-profiles', data: { name: `Library ${key} ${TAG}`, mobile, primarySubject: SUBJECT, qualification: 'B.Ed', experienceYears: 2, classLevels: 'Class 6', locality: 'Boring Road', availability: 'Evenings', approvalStatus: 'approved', user: uid[key], teacherEnquiry: enquiry }, overrideAccess: true })).id
  made.profiles.push(profile)
  const student = (await payload.create({ collection: 'students', data: { name: `Library Student ${index} ${TAG}`, phoneNumber: `5${index}${TAG.slice(-8)}`, studentClass: 'Class 6', subjects: [{ subject: SUBJECT }], locality: 'Kankarbagh', preferredTiming: 'Evening', parentName: 'Parent' }, overrideAccess: true })).id
  made.students.push(student)
  made.allocations.push((await payload.create({ collection: 'teacher-allocations', data: { student, teacher: profile, subject: SUBJECT, status: 'active', allocatedBy: manager, allocatedAt: new Date().toISOString() }, overrideAccess: true })).id)
}

describe('shared library of academic papers', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    for (const [key, role] of [['manager', 'assessment_manager'], ['teacher', 'teacher'], ['teacher2', 'teacher']] as const) {
      const email = `paper-library-${key}-${TAG}@example.com`
      uid[key] = (await payload.create({ collection: 'users', data: { email, password: PASSWORD, role, status: 'active' }, overrideAccess: true })).id
      tok[key] = (await payload.login({ collection: 'users', data: { email, password: PASSWORD } })).token
    }
    await makeTeacher('teacher', 0, uid.manager!)
    await makeTeacher('teacher2', 1, uid.manager!)
  })

  afterAll(async () => {
    const remove = (collection: string, ids: number[], field = 'id') => (ids.length ? payload.delete({ collection, where: { [field]: { in: ids } }, overrideAccess: true }).catch(() => undefined) : undefined)
    await remove('allocation-work', made.allocations, 'allocation')
    await remove('teacher-allocations', made.allocations)
    await remove('students', made.students)
    await remove('teacher-profiles', made.profiles)
    await remove('teacher-enquiries', made.enquiries)
    await remove('question-papers', made.papers)
    await remove('syllabus-chapters', made.chapters)
    await remove('users', Object.values(uid))
  })

  it('treats different spellings of a subject as one', () => {
    expect(subjectCovers('Maths', 'Mathematics')).toBe(true)
    expect(subjectCovers('Science (Phy/Chem/Bio)', 'Physics')).toBe(true)
    expect(subjectCovers('All School Subjects', 'Hindi')).toBe(true)
    expect(subjectCovers('Social Science (SST)', 'Science')).toBe(false)
    expect(subjectCovers('Science', 'Social Science')).toBe(false)
  })

  let chapter = 0
  it('keeps one chapter list per board, class and subject', async () => {
    const body = { board: 'CBSE', studentClass: 'Class 6', subject: SUBJECT, names: ['Motors', 'Sensors', 'motors'] }
    expect((await chapterAdd(req('teacher2', 'POST', body))).status).toBe(403)
    const added = await j(await chapterAdd(req('manager', 'POST', body)))
    expect(added.s).toBe(201)
    expect(added.b.data.skipped).toBe(1)
    made.chapters.push(...added.b.data.docs.map((c: any) => c.id))
    chapter = made.chapters[0]!
    const query = `?board=CBSE&studentClass=Class%206&subject=${encodeURIComponent(SUBJECT)}`
    expect((await j(await myChapters(req('teacher', 'GET', undefined, query)))).b.data.docs).toHaveLength(2)
    expect((await j(await chapterList(req('manager', 'GET', undefined, query)))).b.data.docs).toHaveLength(2)
    expect((await chapterRename(req('manager', 'PATCH', { name: 'Sensors' }), ctx(chapter))).status).toBe(409)
  })

  let shelf = 0
  it('shows a published Wellfind paper to matching teachers without assigning it', async () => {
    expect((await byManager({ board: '' })).s).toBe(400)
    expect((await byManager({})).b.message).toMatch(/chapter/i)
    expect((await byManager({ board: 'ICSE', chapters: [chapter] })).s).toBe(400)
    const res = await byManager({ chapters: [chapter] })
    expect(res.s).toBe(201)
    shelf = res.b.data.doc.id
    const doc = await find(shelf)
    expect(doc).toMatchObject({ mine: false, assigned: false, inLibrary: true, board: 'CBSE', fits: [made.allocations[0]] })
    expect(doc.chapters).toEqual([{ id: chapter, name: 'Motors' }])
    expect((await chapterDelete(req('manager', 'DELETE'), ctx(chapter))).status).toBe(409)

    const otherClass = (await byManager({ studentClass: 'Class 9', sections: questions('nine') })).b.data.doc.id
    expect(await find(otherClass)).toBeUndefined()
    expect((await take('teacher', otherClass, 0)).status).toBe(404)
    expect((await j(await take('teacher', shelf, 0))).b.data).toEqual({ created: 1, skipped: 0 })
    expect((await find(shelf)).records).toHaveLength(1)
    // The same questions cannot be published twice.
    expect((await byManager({ chapters: [chapter] })).s).toBe(409)
  })

  it('hides papers of another board once the student board is known', async () => {
    expect((await studentBoard(req('teacher', 'POST', { allocationId: made.allocations[1], board: 'ICSE' }))).status).toBe(404)
    expect((await studentBoard(req('teacher2', 'POST', { allocationId: made.allocations[1], board: 'ICSE' }))).status).toBe(200)
    expect(await find(shelf, 'teacher2')).toBeUndefined()
    expect((await take('teacher2', shelf, 1)).status).toBe(404)
    expect((await studentBoard(req('teacher2', 'POST', { allocationId: made.allocations[1], board: 'CBSE' }))).status).toBe(200)
    expect(await find(shelf, 'teacher2')).toBeDefined()
    expect((await seen('teacher2')).students[0].board).toBe('CBSE')
  })

  it('keeps a teacher paper private until the manager takes it into the library', async () => {
    expect((await byTeacher({ testCategory: 'growth_checkup' })).s).toBe(403)
    expect((await byTeacher({ board: '' })).s).toBe(400)
    const copy = (await byTeacher({ chapters: [chapter] })).b.data.doc.id
    expect(await find(copy)).toMatchObject({ mine: true, inLibrary: false, libraryStatus: 'none' })
    expect(await find(copy, 'teacher2')).toBeUndefined()
    expect((await sendToLibrary(req('teacher', 'POST'), ctx(copy))).status).toBe(409)

    // Two of the three questions are new: allowed, but the manager is warned.
    await updateMine(req('teacher', 'PATCH', { submit: true, sections: questions('one', 'four', 'five') }), ctx(copy))
    expect((await j(await sendToLibrary(req('teacher', 'POST'), ctx(copy)))).b.data.doc.libraryStatus).toBe('requested')
    expect((await sendToLibrary(req('teacher2', 'POST'), ctx(copy))).status).toBe(404)
    const waiting = (await j(await staffList(req('manager', 'GET', undefined, '?library=requested')))).b.data.docs.map((d: any) => d.id)
    expect(waiting).toContain(copy)
    await updateMine(req('teacher', 'PATCH', { submit: true, sections: questions('one', 'two', 'five') }), ctx(copy))
    await sendToLibrary(req('teacher', 'POST'), ctx(copy))
    const close = (await j(await similar(req('manager'), ctx(copy)))).b.data.docs
    expect(close[0]).toMatchObject({ id: shelf, percent: 67, exact: false })

    expect((await library(req('manager', 'PUT', { action: 'decline' }), ctx(copy))).status).toBe(400)
    expect((await library(req('teacher2', 'PUT', { action: 'share' }), ctx(copy))).status).toBe(403)
    expect((await library(req('manager', 'PUT', { action: 'share' }), ctx(shelf))).status).toBe(409)
    expect((await j(await library(req('manager', 'PUT', { action: 'share' }), ctx(copy)))).b.data.doc).toMatchObject({ libraryStatus: 'shared', inLibrary: true })
    expect(await find(copy, 'teacher2')).toMatchObject({ mine: false, inLibrary: true })
    expect((await j(await take('teacher2', copy, 1))).b.data.created).toBe(1)
    // The author keeps only their own students' marks, and the used paper is now fixed.
    expect(await find(copy)).toMatchObject({ locked: true, records: [] })

    await library(req('manager', 'PUT', { action: 'remove', note: 'Old syllabus' }), ctx(copy))
    expect(await find(copy)).toMatchObject({ libraryStatus: 'declined', libraryNote: 'Old syllabus' })
    expect(await find(copy, 'teacher2')).toBeUndefined()
  })

  it('does not need a chapter for a draft', async () => {
    const draft = (await byManager({ status: 'draft', board: '', sections: questions('six') })).b.data.doc.id
    expect((await staffUpdate(req('manager', 'PATCH', { status: 'published' }), ctx(draft))).status).toBe(400)
    expect((await staffUpdate(req('manager', 'PATCH', { status: 'published', board: 'CBSE', chapters: [chapter] }), ctx(draft))).status).toBe(200)
  })
})
