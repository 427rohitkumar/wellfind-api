import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { getPayload } from 'payload'
import config from '@/payload.config'

/** Direct collection access (Payload REST runs with these rules): students must not read or write others' enrollments. */

const PASSWORD = 'EnrollAccessPass123!'
const EMAIL = {
  staff: 'enroll-access-manager@example.com',
  owner: 'enroll-access-owner@example.com',
  other: 'enroll-access-other@example.com',
}
const SLUG = 'enroll-access-course'
let payload: any
const users: Record<string, any> = {}
let course: number
let enrollment: number

const data = (student: number, email: string) => ({
  course,
  student,
  studentName: 'Access Test',
  studentEmail: email,
  paymentStatus: 'paid',
  status: 'active',
})

async function cleanup() {
  await payload.delete({ collection: 'course-enrollments', where: { studentEmail: { in: Object.values(EMAIL) } }, overrideAccess: true })
  await payload.delete({ collection: 'skill-courses', where: { slug: { equals: SLUG } }, overrideAccess: true })
  await payload.delete({ collection: 'users', where: { email: { in: Object.values(EMAIL) } }, overrideAccess: true })
}

describe('course enrollment access', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    await cleanup()
    for (const [who, role] of [['staff', 'course_manager'], ['owner', 'student'], ['other', 'student']] as const) {
      users[who] = await payload.create({ collection: 'users', data: { email: EMAIL[who], password: PASSWORD, role, status: 'active' }, overrideAccess: true })
    }
    course = (await payload.create({ collection: 'skill-courses', data: { title: 'Access Test Course', slug: SLUG, category: 'Coding', salePrice: 999 }, overrideAccess: true })).id
    enrollment = (await payload.create({ collection: 'course-enrollments', data: data(users.owner.id, EMAIL.owner), overrideAccess: true })).id
  }, 60000)

  afterAll(async () => {
    await cleanup()
  }, 60000)

  const readAs = async (user: unknown) =>
    (await payload.find({ collection: 'course-enrollments', where: { studentEmail: { in: Object.values(EMAIL) } }, user, overrideAccess: false })).docs.map((d: any) => d.id)

  it('shows a student only their own enrollments, and course staff all of them', async () => {
    expect(await readAs(users.other)).toEqual([])
    expect(await readAs(users.owner)).toEqual([enrollment])
    expect(await readAs(users.staff)).toEqual([enrollment])
    await expect(readAs(null)).rejects.toThrow()
  })

  it('does not let a student create a paid enrollment directly', async () => {
    await expect(
      payload.create({ collection: 'course-enrollments', data: data(users.other.id, EMAIL.other), user: users.other, overrideAccess: false }),
    ).rejects.toThrow()
  })
})
