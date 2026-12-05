import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { getPayload } from 'payload'
import config from '@/payload.config'
import { GET as staffList } from '@/app/api/admin/question-papers/route'
import { PATCH as staffUpdate } from '@/app/api/admin/question-papers/[id]/route'
import { PUT as review } from '@/app/api/admin/question-papers/[id]/review/route'
import { GET as myPapers, POST as createMine } from '@/app/api/teachers/me/papers/route'
import { DELETE as deleteMine, PATCH as updateMine } from '@/app/api/teachers/me/papers/[id]/route'
import { POST as conduct } from '@/app/api/teachers/me/papers/[id]/conduct/route'
import { GET as getRecord, POST as markRecord } from '@/app/api/teachers/me/test-records/[workId]/route'
import { GET as history } from '@/app/api/teachers/me/test-history/route'
import { POST as verify } from '@/app/api/public/online-tests/[token]/verify/route'
import { POST as submit } from '@/app/api/public/online-tests/[token]/submit/route'
import { updateWork } from '@/services/teachingService'
import { safeHtml } from '@/lib/safeHtml'

const TAG = `${Date.now()}`
const PASSWORD = 'TeacherPapersPass123!'
const MOBILE = `8${TAG.slice(-9)}`
let payload: any
const tok: Record<string, string> = {}
const uid: Record<string, number> = {}
const made = { enquiry: 0, student: 0, profile: 0, allocation: 0, papers: [] as number[] }

const req = (who: string, method = 'GET', body?: unknown, query = '') =>
  // Staff guards read the path: staff routes need an /api/admin/question-papers URL.
  new Request(`http://localhost:3000/api/${who === 'teacher' ? 'teachers/me/papers' : 'admin/question-papers'}${query}`, {
    method,
    headers: { ...(who ? { Authorization: `Bearer ${tok[who]}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  })
const ctx = (id: number) => ({ params: Promise.resolve({ id: String(id) }) }) as any
const wctx = (id: number) => ({ params: Promise.resolve({ workId: String(id) }) }) as any
const tctx = (token: string) => ({ params: Promise.resolve({ token }) }) as any
const j = async (r: Response) => ({ s: r.status, b: (await r.json()) as any })

const objective = { prompt: '2 + 2 <img src=x onerror=alert(1)>', marks: 2, questionType: 'objective', options: ['3', '4'], correctOptions: [1] }
const written = { prompt: '<b>Explain</b> addition', marks: 8, questionType: 'subjective', subType: 'long_answer' }
const paper = (extra: object = {}) => ({ title: `Own paper ${TAG}`, testCategory: 'academic', testType: 'weekly', board: 'CBSE', studentClass: 'Class 5', subject: 'Mathematics', durationMinutes: 30, submit: true, sections: [{ title: 'A', questions: [objective] }], ...extra })

const create = async (body: object) => {
  const res = await j(await createMine(req('teacher', 'POST', body)))
  if (res.b.data?.doc) made.papers.push(res.b.data.doc.id)
  return res
}
const mine = async (id: number) => (await j(await myPapers(req('teacher')))).b.data.docs.find((d: any) => d.id === id)
const goOnline = async (id: number) => {
  const res = await j(await conduct(req('teacher', 'POST', { allocationIds: [made.allocation], mode: 'online', scheduledAt: new Date(Date.now() - 60000).toISOString() }), ctx(id)))
  expect(res.b.data).toEqual({ created: 1, skipped: 0 })
  const record = (await mine(id)).records[0]
  return { record, token: record.online.testUrl.split('/test/')[1], pin: record.online.accessPin }
}

describe('papers made by teachers, approval and online class tests', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    // The teacher's primary role is Assessment Manager: a multi-role account must still be able to teach.
    for (const [key, role, roles] of [['teacher', 'assessment_manager', ['teacher']], ['manager', 'assessment_manager', []], ['other', 'teacher', []]] as const) {
      const email = `teacher-papers-${key}-${TAG}@example.com`
      uid[key] = (await payload.create({ collection: 'users', data: { email, password: PASSWORD, role, roles: [...roles], status: 'active' }, overrideAccess: true })).id
      tok[key] = (await payload.login({ collection: 'users', data: { email, password: PASSWORD } })).token
    }
    const mobile = `7${TAG.slice(-9)}`
    made.enquiry = (await payload.create({ collection: 'teacher-enquiries', data: { fullName: 'Own Teacher', mobileNumber: mobile, email: `own-${TAG}@example.com`, highestQualification: 'B.Ed', teachingExperience: '2 years', primarySubject: 'Maths', classLevel: 'Class 3-5', teachingLocality: 'Boring Road', preferredAvailability: 'Evenings', agreedToPolicy: true }, overrideAccess: true })).id
    made.profile = (await payload.create({ collection: 'teacher-profiles', data: { name: `Own Teacher ${TAG}`, mobile, primarySubject: 'Maths', qualification: 'B.Ed', experienceYears: 2, classLevels: 'Class 3-5', locality: 'Boring Road', availability: 'Evenings', approvalStatus: 'approved', user: uid.teacher, teacherEnquiry: made.enquiry }, overrideAccess: true })).id
    made.student = (await payload.create({ collection: 'students', data: { name: `Own Student ${TAG}`, phoneNumber: MOBILE, studentClass: 'Class 5', subjects: [{ subject: 'Maths' }], locality: 'Kankarbagh', preferredTiming: 'Evening', parentName: 'Parent' }, overrideAccess: true })).id
    made.allocation = (await payload.create({ collection: 'teacher-allocations', data: { student: made.student, teacher: made.profile, subject: 'Maths', status: 'active', allocatedBy: uid.manager, allocatedAt: new Date().toISOString() }, overrideAccess: true })).id
  })

  afterAll(async () => {
    const remove = (collection: string, where: object) => payload.delete({ collection, where, overrideAccess: true }).catch(() => undefined)
    await remove('allocation-work', { allocation: { equals: made.allocation } })
    await remove('teacher-allocations', { id: { equals: made.allocation } })
    await remove('students', { id: { equals: made.student } })
    await remove('teacher-profiles', { id: { equals: made.profile } })
    await remove('teacher-enquiries', { id: { equals: made.enquiry } })
    await remove('question-papers', { id: { in: made.papers } })
    await remove('users', { id: { in: Object.values(uid) } })
  })

  it('keeps only plain formatting tags', () => {
    expect(safeHtml('<b onclick="x()">Hi</b><script>alert(1)</script><img src=x alt=">" onerror=y> 3 < 5')).toBe('<b>Hi</b>" onerror=y> 3 &lt; 5')
    expect(safeHtml('<scr<b>ipt>')).toBe('&lt;scr<b>ipt>')
  })

  it('publishes a weekly paper at once, cleaned and private to its maker', async () => {
    const res = await create(paper())
    expect(res.s).toBe(201)
    expect(res.b.data.doc.status).toBe('published')
    const doc = await mine(res.b.data.doc.id)
    expect(doc).toMatchObject({ mine: true, locked: false, needsApproval: false, totalMarks: 2 })
    expect(doc.sections[0].questions[0].prompt).toBe('2 + 2 ')
    expect((await updateMine(req('other', 'PATCH', { title: 'x' }), ctx(doc.id))).status).toBe(404)
  })

  it('sends half yearly and annual papers to the Assessment Manager', async () => {
    expect((await create(paper({ testType: 'annual' }))).b.data.doc.status).toBe('pending_review')
    expect((await create(paper({ testCategory: 'growth_checkup' }))).s).toBe(403)
    const draft = (await create(paper({ testType: 'half_yearly', submit: false }))).b.data.doc
    expect(draft.status).toBe('draft')
    const seen = async () => {
      const res = await j(await staffList(req('manager', 'GET', undefined, `?q=${TAG}`)))
      if (res.s !== 200) throw new Error(JSON.stringify(res))
      return res.b.data.docs.map((d: any) => d.id)
    }
    expect(await seen()).not.toContain(draft.id)

    expect((await j(await updateMine(req('teacher', 'PATCH', { submit: true }), ctx(draft.id)))).b.data.doc.status).toBe('pending_review')
    expect(await seen()).toContain(draft.id)
    expect((await conduct(req('teacher', 'POST', { allocationIds: [made.allocation] }), ctx(draft.id))).status).toBe(404)
    expect((await review(req('other', 'PUT', { action: 'approve' }), ctx(draft.id))).status).toBe(403)
    expect((await review(req('manager', 'PUT', { action: 'reject' }), ctx(draft.id))).status).toBe(400)
    await review(req('manager', 'PUT', { action: 'reject', note: 'Add more questions' }), ctx(draft.id))
    expect(await mine(draft.id)).toMatchObject({ status: 'rejected', reviewNote: 'Add more questions' })
    await updateMine(req('teacher', 'PATCH', { submit: true }), ctx(draft.id))
    expect((await staffUpdate(req('manager', 'PATCH', { status: 'rejected' }), ctx(draft.id))).status).toBe(400)
    expect((await j(await review(req('manager', 'PUT', { action: 'approve' }), ctx(draft.id)))).b.data.doc.status).toBe('published')
    expect((await review(req('manager', 'PUT', { action: 'approve' }), ctx(draft.id))).status).toBe(409)
    // Changing an approved paper sends it back for approval.
    expect((await j(await updateMine(req('teacher', 'PATCH', { submit: true, title: `Changed ${TAG}` }), ctx(draft.id)))).b.data.doc.status).toBe('pending_review')
    expect((await deleteMine(req('teacher', 'DELETE'), ctx(draft.id))).status).toBe(200)
  })

  it('records an objective online test automatically, once', async () => {
    const id = (await create(paper())).b.data.doc.id
    const { token, pin, record } = await goOnline(id)
    expect((await verify(req('', 'POST', { phone: MOBILE, pin: '0000' }), tctx(token))).status).toBe(403)
    const open = await j(await verify(req('', 'POST', { phone: MOBILE, pin }), tctx(token)))
    expect(open.b.data.window.state).toBe('open')
    expect(open.b.data.paper.sections[0].questions[0].correctOptions).toBeUndefined()
    const done = await j(await submit(req('', 'POST', { phone: MOBILE, pin, answers: { '0_0': 1 } }), tctx(token)))
    expect(done.b.data).toMatchObject({ objectiveScore: 2, maxScore: 2, hasSubjective: false })
    expect((await submit(req('', 'POST', { phone: MOBILE, pin, answers: { '0_0': 0 } }), tctx(token))).status).toBe(409)
    expect((await mine(id)).records[0]).toMatchObject({ status: 'graded', marks: 2, maxMarks: 2, percentage: 100 })
    await expect(updateWork(payload, { id: uid.teacher, role: 'assessment_manager', roles: ['teacher'] } as any, made.allocation, record.id, { marks: 1 })).rejects.toThrow(/online test/)
    // A used paper cannot be changed or deleted.
    expect((await updateMine(req('teacher', 'PATCH', { submit: true }), ctx(id))).status).toBe(409)
    expect((await deleteMine(req('teacher', 'DELETE'), ctx(id))).status).toBe(409)
  })

  it('waits for the teacher to mark written answers, then shows the history', async () => {
    const id = (await create(paper({ testType: 'unit', subject: 'Science', sections: [{ title: 'A', questions: [objective, written] }] }))).b.data.doc.id
    const { token, pin, record } = await goOnline(id)
    await submit(req('', 'POST', { phone: MOBILE, pin, answers: { '0_0': 1, '0_1': 'Adding numbers' } }), tctx(token))
    expect((await mine(id)).records[0]).toMatchObject({ status: 'submitted', marks: null, maxMarks: 10 })
    expect((await getRecord(req('other'), wctx(record.id))).status).toBe(404)
    expect((await j(await getRecord(req('teacher'), wctx(record.id)))).b.data.answers['0_1']).toBe('Adding numbers')
    expect((await markRecord(req('teacher', 'POST', { subjectiveMarks: { '0_1': 9 } }), wctx(record.id))).status).toBe(400)
    const marked = await j(await markRecord(req('teacher', 'POST', { subjectiveMarks: { '0_1': 5 }, feedback: 'Good' }), wctx(record.id)))
    expect(marked.b.data).toMatchObject({ marks: 7, maxMarks: 10, percentage: 70, status: 'graded' })

    const all = (await j(await history(req('teacher', 'GET', undefined, `?allocationId=${made.allocation}`)))).b.data
    expect(all.summary).toMatchObject({ tests: 2, marked: 2, average: 85 })
    expect(all.subjects).toEqual(['Mathematics', 'Science'])
    expect(all.summary.bySubject.find((s: any) => s.name === 'Science')).toMatchObject({ tests: 1, average: 70 })
    const science = (await j(await history(req('teacher', 'GET', undefined, '?subject=Science')))).b.data
    expect(science.docs).toHaveLength(1)
    expect((await history(req('other', 'GET', undefined, `?allocationId=${made.allocation}`))).status).toBe(404)
  })

  it('refuses an online test without answer keys', async () => {
    const id = (await create(paper({ sections: [{ title: 'A', questions: [{ ...objective, correctOptions: [] }] }] }))).b.data.doc.id
    const res = await j(await conduct(req('teacher', 'POST', { allocationIds: [made.allocation], mode: 'online', scheduledAt: new Date(Date.now() + 3600000).toISOString() }), ctx(id)))
    expect(res.s).toBe(400)
    expect(res.b.message).toMatch(/no correct answer/)
  })
})
