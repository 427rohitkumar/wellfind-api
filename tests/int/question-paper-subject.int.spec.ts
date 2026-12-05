import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { getPayload } from 'payload'
import config from '@/payload.config'
import { GET as list, POST as create } from '@/app/api/admin/question-papers/route'
import { PATCH as update } from '@/app/api/admin/question-papers/[id]/route'

const TAG = `${Date.now()}`
const PASSWORD = 'QuestionPaperPass123!'
let payload: any
let token = ''
let userId = 0
let paperId = 0

const req = (method: string, body?: unknown, query = '') =>
  new Request(`http://localhost:3000/api/admin/question-papers${query}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  })
const data = async (r: Response) => ((await r.json()) as any).data

describe('subject and topic wise question papers', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    const email = `question-paper-${TAG}@example.com`
    userId = (await payload.create({ collection: 'users', data: { email, password: PASSWORD, role: 'super_admin', status: 'active' }, overrideAccess: true })).id
    token = (await payload.login({ collection: 'users', data: { email, password: PASSWORD } })).token
  })

  afterAll(async () => {
    await payload.delete({ collection: 'question-papers', where: { id: { equals: paperId } }, overrideAccess: true }).catch(() => undefined)
    await payload.delete({ collection: 'users', where: { id: { equals: userId } }, overrideAccess: true }).catch(() => undefined)
  })

  it('stores a single-area paper with subject and topic and finds it by topic', async () => {
    const made = (await data(await create(req('POST', { code: `QP-${TAG}`, title: 'Chapter test', testCategory: 'academic', studentClass: 'Class 7', subject: '  Mathematics ', topic: `Fractions ${TAG}`, sections: [{ category: 'academic', title: 'A', questions: [] }] })))).doc
    paperId = made.id
    expect(made.subject).toBe('Mathematics')
    const found = await data(await list(req('GET', undefined, `?q=${encodeURIComponent(`fractions ${TAG}`)}`)))
    expect(found.docs.map((d: any) => d.id)).toEqual([paperId])
  })

  it('updates and clears them, leaving them alone when not sent', async () => {
    const ctx = { params: Promise.resolve({ id: String(paperId) }) } as any
    const kept = (await data(await update(req('PATCH', { title: 'Renamed' }), ctx))).doc
    expect(kept.subject).toBe('Mathematics')
    const long = (await data(await update(req('PATCH', { topic: 'x'.repeat(200) }), ctx))).doc
    expect(long.topic).toHaveLength(120)
    const growth = (await data(await update(req('PATCH', { testCategory: 'growth_checkup' }), ctx))).doc
    expect(growth.subject).toBe('')
    expect(growth.topic).toBe('')
  })
})
