import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { getPayload } from 'payload'
import config from '@/payload.config'
import { GET as list, POST as create } from '@/app/api/admin/question-papers/route'
import { PATCH as update } from '@/app/api/admin/question-papers/[id]/route'
import { PUT as giveTeachers } from '@/app/api/admin/question-papers/[id]/teachers/route'
import { GET as teacherList } from '@/app/api/admin/question-papers/teachers/route'
import { GET as myPapers } from '@/app/api/teachers/me/papers/route'
import { POST as conduct } from '@/app/api/teachers/me/papers/[id]/conduct/route'

const TAG = `${Date.now()}`
const PASSWORD = 'TestManagementPass123!'
let payload: any
const tok: Record<string, string> = {}
const uid: Record<string, number> = {}
const made = { paper: 0, enquiry: 0, student: 0, profile: 0, allocation: 0 }

const req = (who: string, method = 'GET', body?: unknown, query = '') =>
  new Request(`http://localhost:3000/api/admin/question-papers${query}`, {
    method,
    headers: { Authorization: `Bearer ${tok[who]}`, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  })
const ctx = (id: number) => ({ params: Promise.resolve({ id: String(id) }) }) as any
const j = async (r: Response) => ({ s: r.status, b: (await r.json()) as any })
const academic = (extra: object = {}) => ({ code: `TM-${TAG}`, title: 'Weekly maths', testCategory: 'academic', testType: 'weekly', board: 'CBSE', studentClass: 'Class 8', subject: 'Mathematics', status: 'published', totalMarks: 20, sections: [{ category: 'psychology', title: 'Part one', questions: [{ prompt: `2 + 2 (${TAG})`, marks: 2, options: ['3', '4'], correctOptions: [1] }] }], ...extra })

describe('academic papers given to teachers', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    for (const [key, role] of [['manager', 'assessment_manager'], ['teacher', 'teacher'], ['other', 'teacher']] as const) {
      const email = `test-mgmt-${key}-${TAG}@example.com`
      uid[key] = (await payload.create({ collection: 'users', data: { email, password: PASSWORD, role, status: 'active' }, overrideAccess: true })).id
      tok[key] = (await payload.login({ collection: 'users', data: { email, password: PASSWORD } })).token
    }
    const mobile = `9${TAG.slice(-9)}`
    made.enquiry = (await payload.create({ collection: 'teacher-enquiries', data: { fullName: 'Paper Teacher', mobileNumber: mobile, email: `paper-${TAG}@example.com`, highestQualification: 'B.Ed', teachingExperience: '2 years', primarySubject: 'Maths', classLevel: 'Class 6-8', teachingLocality: 'Boring Road', preferredAvailability: 'Evenings', agreedToPolicy: true }, overrideAccess: true })).id
    made.profile = (await payload.create({ collection: 'teacher-profiles', data: { name: `Paper Teacher ${TAG}`, mobile, primarySubject: 'Maths', qualification: 'B.Ed', experienceYears: 2, classLevels: 'Class 6-8', locality: 'Boring Road', availability: 'Evenings', approvalStatus: 'approved', user: uid.teacher, teacherEnquiry: made.enquiry }, overrideAccess: true })).id
    made.student = (await payload.create({ collection: 'students', data: { name: `Paper Student ${TAG}`, phoneNumber: mobile, studentClass: 'Class 7', subjects: [{ subject: 'Maths' }], locality: 'Kankarbagh', preferredTiming: 'Evening', parentName: 'Parent' }, overrideAccess: true })).id
    made.allocation = (await payload.create({ collection: 'teacher-allocations', data: { student: made.student, teacher: made.profile, subject: 'Maths', status: 'active', allocatedBy: uid.manager, allocatedAt: new Date().toISOString() }, overrideAccess: true })).id
  })

  afterAll(async () => {
    const remove = (collection: string, where: object) => payload.delete({ collection, where, overrideAccess: true }).catch(() => undefined)
    await remove('allocation-work', { allocation: { equals: made.allocation } })
    await remove('teacher-allocations', { id: { equals: made.allocation } })
    await remove('students', { id: { equals: made.student } })
    await remove('teacher-profiles', { id: { equals: made.profile } })
    await remove('teacher-enquiries', { id: { equals: made.enquiry } })
    await remove('question-papers', { id: { equals: made.paper } })
    await remove('users', { id: { in: Object.values(uid) } })
  })

  it('requires class and subject, and keeps Growth Check-up areas out of academic papers', async () => {
    expect((await create(req('manager', 'POST', academic({ subject: '' })))).status).toBe(400)
    expect((await create(req('manager', 'POST', academic({ studentClass: 'All Classes' })))).status).toBe(400)
    const res = await j(await create(req('manager', 'POST', academic())))
    expect(res.s).toBe(201)
    const doc = res.b.data.doc
    made.paper = doc.id
    expect(doc.sections[0].category).toBe('academic')
    expect(doc.mode).toBe('both')
    expect(doc.academicSession).toMatch(/^\d{4}-\d{2}$/)
    const found = await j(await list(req('manager', 'GET', undefined, `?testCategory=academic&testType=weekly&subject=mathematics&q=tm-${TAG}`)))
    expect(found.b.data.docs.map((d: any) => d.id)).toEqual([made.paper])
  })

  // A Class 8 paper does not suit the Class 7 student, so the library does not show it.
  it('is invisible to a teacher until it is assigned', async () => {
    expect((await j(await myPapers(req('teacher')))).b.data.docs.some((d: any) => d.id === made.paper)).toBe(false)
    expect((await conduct(req('teacher', 'POST', { allocationIds: [made.allocation] }), ctx(made.paper))).status).toBe(404)
    expect((await giveTeachers(req('teacher', 'PUT', { teacherIds: [uid.teacher] }), ctx(made.paper))).status).toBe(403)
    const teachers = (await j(await teacherList(req('manager')))).b.data.docs
    expect(teachers.some((t: any) => t.id === uid.teacher)).toBe(true)
    expect((await giveTeachers(req('manager', 'PUT', { teacherIds: [uid.manager] }), ctx(made.paper))).status).toBe(400)
  })

  it('lets the assigned teacher give it to their own student once', async () => {
    const saved = await j(await giveTeachers(req('manager', 'PUT', { teacherIds: [uid.teacher, uid.other] }), ctx(made.paper)))
    expect(saved.b.data.doc.teachers).toHaveLength(2)
    const mine = (await j(await myPapers(req('teacher')))).b.data
    expect(mine.docs.find((d: any) => d.id === made.paper).sections[0].questions[0].correctOptions).toEqual([1])
    expect(mine.students.map((s: any) => s.allocationId)).toContain(made.allocation)
    // Another teacher with the same paper cannot record for a student who is not theirs.
    expect((await conduct(req('other', 'POST', { allocationIds: [made.allocation] }), ctx(made.paper))).status).toBe(404)
    const first = await j(await conduct(req('teacher', 'POST', { allocationIds: [made.allocation], testDate: '2026-12-10' }), ctx(made.paper)))
    expect(first.b.data).toEqual({ created: 1, skipped: 0 })
    const again = await j(await conduct(req('teacher', 'POST', { allocationIds: [made.allocation] }), ctx(made.paper)))
    expect(again.b.data).toEqual({ created: 0, skipped: 1 })
    const record = (await j(await myPapers(req('teacher')))).b.data.docs.find((d: any) => d.id === made.paper).records[0]
    expect(record).toMatchObject({ allocationId: made.allocation, maxMarks: 20, status: 'assigned', testDate: '2026-12-10' })
  })

  it('takes the paper back when the teacher is removed or it is unpublished', async () => {
    await giveTeachers(req('manager', 'PUT', { teacherIds: [uid.other] }), ctx(made.paper))
    expect((await j(await myPapers(req('teacher')))).b.data.docs.some((d: any) => d.id === made.paper)).toBe(false)
    await update(req('manager', 'PATCH', { status: 'draft' }), ctx(made.paper))
    expect((await j(await myPapers(req('other')))).b.data.docs.some((d: any) => d.id === made.paper)).toBe(false)
  })
})
