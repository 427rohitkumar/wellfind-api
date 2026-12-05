import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { getPayload } from 'payload'
import config from '@/payload.config'
import { GET as candidates, POST as assign } from '@/app/api/admin/enquiry-tests/assign/route'
import { PATCH as adminPatch } from '@/app/api/admin/enquiry-tests/[id]/route'
import { POST as adminLink } from '@/app/api/admin/enquiry-tests/[id]/online-link/route'
import { GET as myTests } from '@/app/api/teachers/me/tests/route'
import { POST as verify } from '@/app/api/public/online-tests/[token]/verify/route'
import { POST as submit } from '@/app/api/public/online-tests/[token]/submit/route'

const TAG = `${Date.now()}`
const PASSWORD = 'OnlineTestPass123!'
const PHONE = '9876534401'
let payload: any
const tok: Record<string, string> = {}
const uid: Record<string, number> = {}
const made = { enquiry: 0, paper: 0, test: 0 }
let link: { token: string; accessPin: string }

const ctx = (p: Record<string, string | number>) => ({ params: Promise.resolve(Object.fromEntries(Object.entries(p).map(([k, v]) => [k, String(v)]))) }) as any
const req = (who: string | null, method = 'GET', body?: unknown, url = 'http://localhost:3000/api/admin/enquiry-tests/assign') =>
  new Request(url, {
    method,
    headers: { ...(who ? { Authorization: `Bearer ${tok[who]}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  })
const j = async (r: Response) => ({ s: r.status, b: (await r.json()) as any })
const open = (pin = link.accessPin) => verify(req(null, 'POST', { phone: PHONE, pin }), ctx({ token: link.token })).then(j)
const send = () => submit(req(null, 'POST', { phone: PHONE, pin: link.accessPin, answers: { '0_0': 1 } }), ctx({ token: link.token })).then(j)
const startIn = (ms: number) => adminPatch(req('admin', 'PATCH', { scheduledAt: new Date(Date.now() + ms).toISOString() }), ctx({ id: made.test })).then(j)
const teacherSees = async () => (await myTests(req('teacher')).then(j)).b.data.docs.some((t: any) => t.id === made.test)
const body = (extra: object = {}) => ({ questionPaper: made.paper, mode: 'digital', tester: uid.teacher, scheduledAt: new Date(Date.now() + 3600000).toISOString(), students: [{ studentEnquiryId: made.enquiry }], ...extra })

describe('online test assignment and time window', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    for (const [key, role] of [['admin', 'super_admin'], ['teacher', 'teacher']] as const) {
      const email = `online-test-${key}-${TAG}@example.com`
      const user = await payload.create({ collection: 'users', data: { email, password: PASSWORD, role, status: 'active' }, overrideAccess: true })
      uid[key] = user.id
      tok[key] = (await payload.login({ collection: 'users', data: { email, password: PASSWORD } })).token
    }
    const e = await payload.create({ collection: 'student-enquiries', data: { name: `Online Student ${TAG}`, phoneNumber: PHONE, studentClass: 'Class 7', subjects: [{ subject: 'Maths' }], preferredTiming: 'Evening', locality: 'Kankarbagh', budgetRange: '3000-4000', agreedToPolicy: true }, overrideAccess: true })
    made.enquiry = e.id
    for (const enquiryStatus of ['contacted', 'in_progress']) await payload.update({ collection: 'student-enquiries', id: e.id, data: { enquiryStatus }, overrideAccess: true })
    const paper = await payload.create({ collection: 'question-papers', data: { code: `OT-${TAG}`, title: 'Online paper', studentClass: 'Class 7', mode: 'both', status: 'published', durationMinutes: 30, totalMarks: 2, sections: [{ category: 'academic', title: 'Maths', questions: [{ prompt: '1 + 1', marks: 2, questionType: 'objective', subType: 'mcq', options: ['1', '2'], correctOptions: [1] }] }] }, overrideAccess: true })
    made.paper = paper.id
  })

  afterAll(async () => {
    const remove = (collection: string, where: object) => payload.delete({ collection, where, overrideAccess: true }).catch(() => undefined)
    await remove('enquiry-tests', { studentEnquiry: { equals: made.enquiry } })
    await remove('question-papers', { id: { equals: made.paper } })
    await remove('student-enquiries', { id: { equals: made.enquiry } })
    await remove('users', { id: { in: Object.values(uid) } })
  })

  it('lists the student of the class and keeps an unpaid test unscheduled', async () => {
    const list = await j(await candidates(req('admin', 'GET', undefined, 'http://localhost:3000/api/admin/enquiry-tests/assign?class=Class%207')))
    expect(list.b.data.docs.some((d: any) => d.studentEnquiryId === made.enquiry)).toBe(true)
    const res = await j(await assign(req('admin', 'POST', body())))
    expect(res.b.data.awaitingPayment).toBe(1)
    made.test = res.b.data.results[0].testId
    expect(await teacherSees()).toBe(false)
  })

  it('schedules after waiving, shows the test to the teacher and refuses non-staff', async () => {
    const res = await j(await assign(req('admin', 'POST', body({ waivePayment: true }))))
    expect(res.b.data.scheduled).toBe(1)
    expect(await teacherSees()).toBe(true)
    expect((await assign(req('teacher', 'POST', body()))).status).toBe(403)
  })

  it('hides questions and refuses answers before the start time', async () => {
    link = (await j(await adminLink(req('admin', 'POST'), ctx({ id: made.test })))).b.data
    const res = await open()
    expect(res.b.data.window.state).toBe('not_started')
    expect(res.b.data.paper.sections).toEqual([])
    expect((await send()).s).toBe(409)
  })

  it('refuses a late opening and submission', async () => {
    await startIn(-2 * 3600000)
    const res = await open()
    expect(res.b.data.window.state).toBe('expired')
    expect(res.b.data.paper.sections).toEqual([])
    expect((await send()).s).toBe(410)
  })

  it('opens inside the window without answer keys and accepts one submission', async () => {
    await startIn(-60000)
    const res = await open()
    expect(res.b.data.window.state).toBe('open')
    expect(res.b.data.paper.sections[0].questions[0].correctOptions).toBeUndefined()
    expect((await send()).b.data.objectiveScore).toBe(2)
    expect((await send()).s).toBe(409)
  })

  it('locks the link after repeated wrong PINs', async () => {
    const wrong = link.accessPin === '1111' ? '2222' : '1111'
    for (let i = 0; i < 5; i++) expect((await open(wrong)).s).toBe(403)
    expect((await open()).s).toBe(429)
  })
})
