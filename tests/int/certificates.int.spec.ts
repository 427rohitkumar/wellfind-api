import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { getPayload } from 'payload'
import config from '@/payload.config'
import { GET as reviewQueue } from '@/app/api/courses/certificates/review/route'
import { GET as adminList } from '@/app/api/courses/certificates/route'
import { PUT as saveSettings } from '@/app/api/courses/certificates/settings/route'
import { POST as approve } from '@/app/api/courses/certificates/enrollments/[enrollmentId]/approve/route'
import { POST as reject } from '@/app/api/courses/certificates/enrollments/[enrollmentId]/reject/route'
import { GET as adminDetail } from '@/app/api/courses/certificates/[id]/route'
import { POST as revoke } from '@/app/api/courses/certificates/[id]/revoke/route'
import { GET as studentList } from '@/app/api/student/certificates/route'
import { GET as studentPdf } from '@/app/api/student/certificates/[id]/pdf/route'
import { GET as verify } from '@/app/api/public/certificates/verify/[certificateId]/route'

const PASSWORD = 'CertSpecPass123!'
const EMAIL = {
  admin: 'cert-spec-manager@example.com',
  student: 'cert-spec-student@example.com',
  other: 'cert-spec-other@example.com',
}
let payload: any
const tok: Record<string, string> = {}
const ids: Record<string, number> = {}

const R = (who: string | null, path: string, method = 'GET', body?: unknown) =>
  new Request(`http://localhost:3000${path}`, {
    method,
    headers: { ...(who ? { Authorization: `Bearer ${tok[who]}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
const j = async (r: Response) => ({ s: r.status, b: (await r.json()) as any })
const ctx = <K extends string>(key: K, value: unknown) => ({ params: Promise.resolve({ [key]: String(value) } as Record<K, string>) })

const doApprove = async (who: string, enrollment: number, body: unknown = {}) =>
  j(await approve(R(who, '/api/courses/certificates/x', 'POST', body), ctx('enrollmentId', enrollment)))
const doVerify = async (certificateId: string) => j(await verify(R(null, '/api/courses/certificates/x'), ctx('certificateId', certificateId)))

const enrollmentData = (course: number, extra: Record<string, unknown> = {}) => ({
  course,
  student: ids.student,
  studentName: 'Asha Kumari',
  studentEmail: EMAIL.student,
  paymentStatus: 'paid',
  status: 'active',
  completionPercent: 100,
  totalLessonsCount: 4,
  completedLessonsCount: 4,
  quizAttemptedCount: 4,
  quizCorrectCount: 3,
  completedAt: new Date().toISOString(),
  ...extra,
})

async function cleanup() {
  const where = { studentEmail: { equals: EMAIL.student } }
  const enrollments = await payload.find({ collection: 'course-enrollments', where, limit: 50, overrideAccess: true })
  const enrollmentIds = enrollments.docs.map((d: any) => d.id)
  if (enrollmentIds.length) {
    await payload.delete({ collection: 'course-certificates', where: { enrollment: { in: enrollmentIds } }, overrideAccess: true })
    await payload.delete({ collection: 'course-enrollments', where, overrideAccess: true })
  }
  await payload.delete({ collection: 'skill-courses', where: { slug: { like: 'cert-spec-' } }, overrideAccess: true })
  await payload.delete({ collection: 'users', where: { email: { in: Object.values(EMAIL) } }, overrideAccess: true })
}

describe('course certificates', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    await cleanup()
    for (const [who, role] of [['admin', 'course_manager'], ['student', 'student'], ['other', 'student']] as const) {
      const user = await payload.create({ collection: 'users', data: { email: EMAIL[who], password: PASSWORD, role, status: 'active' }, overrideAccess: true })
      ids[who] = user.id
      tok[who] = (await payload.login({ collection: 'users', data: { email: EMAIL[who], password: PASSWORD } })).token
    }
    const course = async (key: string, extra: Record<string, unknown> = {}) =>
      (await payload.create({ collection: 'skill-courses', data: { title: 'Video Editing: Premiere Pro & After Effects', slug: `cert-spec-${key}`, category: 'Video Editing', salePrice: 999, ...extra }, overrideAccess: true })).id
    ids.course = await course('main')
    ids.strictCourse = await course('strict', { certificateMinQuizScore: 90 })
    ids.done = (await payload.create({ collection: 'course-enrollments', data: enrollmentData(ids.course), overrideAccess: true })).id
    ids.half = (await payload.create({ collection: 'course-enrollments', data: enrollmentData(ids.course, { completionPercent: 50, completedAt: null }), overrideAccess: true })).id
    ids.lowScore = (await payload.create({ collection: 'course-enrollments', data: enrollmentData(ids.strictCourse), overrideAccess: true })).id
    ids.parallel = (await payload.create({ collection: 'course-enrollments', data: enrollmentData(ids.course), overrideAccess: true })).id
    await payload.updateGlobal({ slug: 'certificate-settings', data: { signatoryName: '', signatoryDesignation: '' }, overrideAccess: true })
  }, 60000)

  afterAll(async () => {
    await cleanup()
  }, 60000)

  it('needs a signatory, course completion and the required quiz score', { timeout: 30000 }, async () => {
    expect((await doApprove('admin', ids.done)).b.message).toContain('signatory')

    const saved = await j(await saveSettings(R('admin', '/api/courses/certificates/settings', 'PUT', { signatoryName: 'Rohit Kumar', signatoryDesignation: 'Director' })))
    expect(saved.s).toBe(200)

    const half = await doApprove('admin', ids.half)
    expect(half.s).toBe(422)
    expect(half.b.message).toContain('50%')

    const low = await doApprove('admin', ids.lowScore)
    expect(low.s).toBe(422)
    expect(low.b.message).toContain('90%')

    const queue = await j(await reviewQueue(R('admin', '/api/courses/certificates/review')))
    const state = (id: number) => queue.b.data.docs.find((d: any) => d.enrollmentId === id)?.state
    expect(state(ids.done)).toBe('pending_approval')
    expect(state(ids.half)).toBe('in_progress')
  })

  it('lets only course staff approve, reject or list', { timeout: 30000 }, async () => {
    expect((await doApprove('student', ids.done)).s).toBe(403)
    expect((await j(await adminList(R('student', '/api/courses/certificates')))).s).toBe(403)
    expect((await j(await reviewQueue(R(null, '/api/courses/certificates/review')))).s).toBe(401)
  })

  it('stops a student writing or reading enrollments directly', { timeout: 30000 }, async () => {
    const user = await payload.findByID({ collection: 'users', id: ids.other, overrideAccess: true })
    await expect(
      payload.create({ collection: 'course-enrollments', data: enrollmentData(ids.course, { student: ids.other }), user, overrideAccess: false }),
    ).rejects.toThrow()
    const seen = await payload.find({ collection: 'course-enrollments', user, overrideAccess: false })
    expect(seen.docs).toHaveLength(0)
  })

  it('rejects with a reason and allows approval later', { timeout: 30000 }, async () => {
    const noReason = await j(await reject(R('admin', '/api/courses/certificates/x', 'POST', { reason: '' }), ctx('enrollmentId', ids.done)))
    expect(noReason.s).toBe(400)
    const rejected = await j(await reject(R('admin', '/api/courses/certificates/x', 'POST', { reason: 'Project work not submitted' }), ctx('enrollmentId', ids.done)))
    expect(rejected.s).toBe(200)

    const mine = await j(await studentList(R('student', '/api/student/certificates')))
    expect(mine.b.data.pending.some((p: any) => p.enrollmentId === ids.done)).toBe(false)
  })

  it('issues, verifies, downloads, revokes and re-issues', { timeout: 60000 }, async () => {
    const issued = await doApprove('admin', ids.done, { studentName: 'Asha  Kumari Singh' })
    expect(issued.s).toBe(201)
    const cert = issued.b.data.certificate
    expect(cert.certificateId).toMatch(/^WF-[2-9A-Z]{4}(-[2-9A-Z]{4}){3}$/)
    expect(cert.studentName).toBe('Asha Kumari Singh')
    expect(cert.signatoryName).toBe('Rohit Kumar')
    expect(cert.verificationUrl).toContain(`/verify/${cert.certificateId}`)

    const again = await doApprove('admin', ids.done)
    expect(again.s).toBe(200)
    expect(again.b.data.certificate.certificateId).toBe(cert.certificateId)

    const check = await doVerify(cert.certificateId.toLowerCase())
    expect(check.s).toBe(200)
    expect(check.b.data.status).toBe('VALID')
    expect(Object.keys(check.b.data).sort()).toEqual(
      ['authentic', 'certificateId', 'completionDate', 'courseName', 'issueDate', 'issuedBy', 'status', 'studentName'],
    )
    expect((await doVerify('WF-2222-3333-4444-5555')).s).toBe(404)
    expect((await doVerify('1')).s).toBe(404)

    const stored = await payload.findByID({ collection: 'course-certificates', id: cert.id, overrideAccess: true })
    expect(stored.filename).toBe(`${cert.certificateId}.pdf`)

    const file = await studentPdf(R('student', '/api/courses/certificates/x'), ctx('id', cert.id))
    expect(file.status).toBe(200)
    expect(file.headers.get('content-type')).toBe('application/pdf')
    expect(Buffer.from(await file.arrayBuffer()).subarray(0, 5).toString()).toBe('%PDF-')
    expect((await studentPdf(R('other', '/api/courses/certificates/x'), ctx('id', cert.id))).status).toBe(404)

    const found = await j(await adminList(R('admin', `/api/courses/certificates?q=${cert.certificateId}`)))
    expect(found.b.data.docs).toHaveLength(1)

    const noReason = await j(await revoke(R('admin', '/api/courses/certificates/x', 'POST', { reason: ' ' }), ctx('id', cert.id)))
    expect(noReason.s).toBe(400)
    const revoked = await j(await revoke(R('admin', '/api/courses/certificates/x', 'POST', { reason: 'Name was wrong' }), ctx('id', cert.id)))
    expect(revoked.s).toBe(200)
    expect((await doVerify(cert.certificateId)).b.data.status).toBe('REVOKED')
    expect((await studentPdf(R('student', '/api/courses/certificates/x'), ctx('id', cert.id))).status).toBe(403)

    const detail = await j(await adminDetail(R('admin', '/api/courses/certificates/x'), ctx('id', cert.id)))
    expect(detail.b.data.history.map((h: any) => h.action)).toEqual(['issued', 'revoked'])

    const reissued = await doApprove('admin', ids.done)
    expect(reissued.s).toBe(201)
    expect(reissued.b.data.certificate.certificateId).not.toBe(cert.certificateId)
  })

  it('creates one certificate when approved twice at the same moment', { timeout: 60000 }, async () => {
    const results = await Promise.all([doApprove('admin', ids.parallel), doApprove('admin', ids.parallel)])
    expect(results.map((r) => r.s).sort()).toEqual([200, 201])
    const rows = await payload.find({ collection: 'course-certificates', where: { enrollment: { equals: ids.parallel } }, overrideAccess: true })
    expect(rows.totalDocs).toBe(1)
  })
})
