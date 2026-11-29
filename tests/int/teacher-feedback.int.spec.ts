import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { getPayload } from 'payload'
import config from '@/payload.config'
import { POST as createFeedbackLinkRoute } from '@/app/api/teacher-allocations/[id]/feedback-link/route'
import { GET as listAllocationFeedbacksRoute } from '@/app/api/teacher-allocations/[id]/feedbacks/route'
import { GET as publicByTokenRoute } from '@/app/api/public/teacher-feedback/[token]/route'
import { POST as publicLookupRoute } from '@/app/api/public/teacher-feedback/lookup/route'
import { POST as publicSubmitRoute } from '@/app/api/public/teacher-feedback/submit/route'
import { GET as adminListFeedbacksRoute } from '@/app/api/admin/teacher-feedbacks/route'

const TAG = `${Date.now()}`
const PASSWORD = 'FeedbackTestPass123!'
let payload: any
const tok: Record<string, string> = {}
const uid: Record<string, number> = {}
const made = { enquiry: 0, student: 0, teacherEnquiry: 0, profile: 0, alloc: 0 }

const ctx = (id: number) => ({ params: Promise.resolve({ id: String(id) }) }) as any
const req = (who: string | null, method = 'GET', body?: unknown, url = 'http://localhost:3000/api/x') =>
  new Request(url, {
    method,
    headers: {
      ...(who ? { Authorization: `Bearer ${tok[who]}` } : {}),
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  })
const j = async (r: Response) => ({ s: r.status, b: (await r.json()) as any })

describe('teacher feedback flow', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    for (const [key, role] of [['admin', 'super_admin'], ['teacher', 'teacher']] as const) {
      const email = `fb-${key}-${TAG}@example.com`
      const user = await payload.create({ collection: 'users', data: { email, password: PASSWORD, role, status: 'active' }, overrideAccess: true })
      uid[key] = user.id
      tok[key] = (await payload.login({ collection: 'users', data: { email, password: PASSWORD } })).token
    }
    const e = await payload.create({
      collection: 'student-enquiries',
      data: { name: `FB Student ${TAG}`, phoneNumber: '9876500111', studentClass: 'Class 8', subjects: [{ subject: 'Science' }], preferredTiming: 'Evening', locality: 'Boring Road', budgetRange: '3000-4000', agreedToPolicy: true },
      overrideAccess: true,
    })
    made.enquiry = e.id
    const te = await payload.create({
      collection: 'teacher-enquiries',
      data: { fullName: 'FB Tutor', mobileNumber: '9876500222', email: `fb-enq-${TAG}@example.com`, highestQualification: 'M.Sc', teachingExperience: '3 years', primarySubject: 'Science', classLevel: 'Class 6-8', teachingLocality: 'Boring Road', preferredAvailability: 'Evenings', agreedToPolicy: true },
      overrideAccess: true,
    })
    made.teacherEnquiry = te.id
    const profile = await payload.create({
      collection: 'teacher-profiles',
      data: { name: 'FB Tutor', mobile: '9876500222', primarySubject: 'Science', qualification: 'M.Sc', experienceYears: 3, classLevels: 'Class 6-8', locality: 'Boring Road', availability: 'Evenings', approvalStatus: 'approved', user: uid.teacher, teacherEnquiry: te.id },
      overrideAccess: true,
    })
    made.profile = profile.id
    const student = await payload.create({
      collection: 'students',
      data: { name: `FB Student ${TAG}`, phoneNumber: '9876500111', studentClass: 'Class 8', subjects: [{ subject: 'Science' }], locality: 'Boring Road', preferredTiming: 'Evening', studentEnquiry: e.id },
      overrideAccess: true,
    })
    made.student = student.id
    const alloc = await payload.create({
      collection: 'teacher-allocations',
      data: { student: student.id, teacher: profile.id, subject: 'Science', status: 'accepted', allocatedBy: uid.admin, allocatedAt: new Date().toISOString(), monthlyFee: 3500, commissionPercent: 25, teacherPayout: 2625, commissionAmount: 875 },
      overrideAccess: true,
    })
    made.alloc = alloc.id
  })

  afterAll(async () => {
    const remove = (collection: string, where: object) => payload.delete({ collection, where, overrideAccess: true }).catch(() => undefined)
    await remove('teacher-feedbacks', { allocation: { equals: made.alloc } })
    await remove('teacher-allocations', { id: { equals: made.alloc } })
    await remove('students', { id: { equals: made.student } })
    await remove('teacher-profiles', { id: { equals: made.profile } })
    await remove('teacher-enquiries', { id: { equals: made.teacherEnquiry } })
    await remove('student-enquiries', { id: { equals: made.enquiry } })
    await remove('users', { id: { in: Object.values(uid) } })
  })

  it('supports teacher feedback link generation, public token submit, phone/ID lookup, and admin/teacher listing', async () => {
    // 1. Teacher generates feedback link
    const linkRes = await j(await createFeedbackLinkRoute(req('teacher', 'POST'), ctx(made.alloc)))
    expect(linkRes.s).toBe(200)
    const token = linkRes.b.data.feedbackToken as string
    expect(token).toMatch(/^[a-f0-9]{32}$/)
    expect(linkRes.b.data.feedbackUrl).toContain(`/feedback/${token}`)

    // 2. Public GET by token exposes safe details
    const pubGet = await j(await publicByTokenRoute(new Request(`http://localhost:3000/api/public/teacher-feedback/${token}`), { params: Promise.resolve({ token }) } as any))
    expect(pubGet.s).toBe(200)
    expect(pubGet.b.data).toMatchObject({ allocationId: made.alloc, subject: 'Science', teacher: { name: 'FB Tutor' } })

    // 3. Submit feedback via token link
    const sub1 = await j(await publicSubmitRoute(req(null, 'POST', { token, rating: 5, message: 'Very clear explanation and punctual!' })))
    expect(sub1.s).toBe(201)
    expect(sub1.b.data).toMatchObject({ rating: 5, satisfied: true })

    // 4. Public lookup by phone number and Student ID
    const byPhone = await j(await publicLookupRoute(req(null, 'POST', { phoneNumber: '9876500111' })))
    expect(byPhone.s).toBe(200)
    expect(byPhone.b.data.students[0].allocations[0]).toMatchObject({ allocationId: made.alloc, teacherName: 'FB Tutor' })

    const byId = await j(await publicLookupRoute(req(null, 'POST', { studentId: made.student })))
    expect(byId.s).toBe(200)
    expect(byId.b.data.students[0].id).toBe(made.student)

    // 5. Submit feedback via lookup allocationId (low rating / unsatisfied)
    const sub2 = await j(await publicSubmitRoute(req(null, 'POST', { allocationId: made.alloc, rating: 2, satisfied: false, message: 'Need more practice worksheets.' })))
    expect(sub2.s).toBe(201)
    expect(sub2.b.data).toMatchObject({ rating: 2, satisfied: false })

    // 6. Teacher & Admin can view feedbacks
    const tList = await j(await listAllocationFeedbacksRoute(req('teacher', 'GET'), ctx(made.alloc)))
    expect(tList.s).toBe(200)
    expect(tList.b.data.docs).toHaveLength(2)

    const aList = await j(await adminListFeedbacksRoute(req('admin', 'GET', undefined, `http://localhost:3000/api/admin/teacher-feedbacks?teacherId=${made.profile}`)))
    expect(aList.s).toBe(200)
    expect(aList.b.data.summary).toMatchObject({ totalCount: 2, averageRating: 3.5, unsatisfiedCount: 1 })
  })
})
