import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { v2 as cloudinary } from 'cloudinary'
import { getPayload } from 'payload'
import config from '@/payload.config'
import { GET as list, POST as create } from '@/app/api/study-materials/route'
import { DELETE as remove, GET as read, PATCH as update } from '@/app/api/study-materials/[id]/route'
import { GET as summary } from '@/app/api/study-materials/summary/route'
import { POST as chapterAdd } from '@/app/api/study-materials/chapters/route'
import { DELETE as chapterDelete, PATCH as chapterRename } from '@/app/api/study-materials/chapters/[id]/route'
import { GET as publicList } from '@/app/api/public/study-materials/route'
import { GET as publicCatalog } from '@/app/api/public/study-materials/catalog/route'
import { GET as publicNote } from '@/app/api/public/study-materials/[id]/route'
import { GET as publicByPath } from '@/app/api/public/study-materials/by-path/route'
import { POST as upload } from '@/app/api/uploads/route'
import { cleanNoteHtml, noteHtml, youtubeId } from '@/lib/studyContent'

const TAG = `${Date.now()}`
const PASSWORD = 'StudyMaterialPass123!'
// A subject of its own, so chapters and notes here do not touch other tests.
const SUBJECT = `Astronomy ${TAG}`
const COURSE = `Video Editing ${TAG}`
let payload: any
const tok: Record<string, string> = {}
const uid: Record<string, number> = {}
const made = { enquiries: [] as number[], students: [] as number[], profiles: [] as number[], allocations: [] as number[], notes: [] as number[], chapters: [] as number[] }

const req = (who: string | null, method = 'GET', body?: unknown, query = '') =>
  new Request(`http://localhost:3000/api/study-materials${query}`, {
    method,
    headers: { ...(who ? { Authorization: `Bearer ${tok[who]}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  })
const ctx = (id: number | string) => ({ params: Promise.resolve({ id: String(id) }) }) as any
const j = async (r: Response) => ({ s: r.status, b: (await r.json()) as any })

const note = (extra: object = {}) => ({ title: `Planets ${TAG}`, board: 'CBSE', studentClass: 'Class 6', subject: SUBJECT, chapterTitle: 'The Planets', body: '<h2>Planets</h2><p>Eight of them.</p>', ...extra })
const make = async (who: string, extra: object = {}) => {
  const res = await j(await create(req(who, 'POST', note(extra))))
  if (res.b.data?.doc) made.notes.push(res.b.data.doc.id)
  return res
}
const change = async (who: string, id: number, body: object) => j(await update(req(who, 'PATCH', body), ctx(id)))
const mine = async (who: string, query: string) => (await j(await list(req(who, 'GET', undefined, query)))).b.data

describe('study material', () => {
  let chapterId = 0
  let publishedId = 0

  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    const users = [['admin', 'super_admin'], ['manager', 'content_manager'], ['limited', 'content_manager'], ['teacher', 'teacher'], ['applicant', 'teacher'], ['finance', 'finance_manager']] as const
    for (const [key, role] of users) {
      const email = `study-${key}-${TAG}@example.com`
      uid[key] = (await payload.create({ collection: 'users', data: { email, password: PASSWORD, role, status: 'active', ...(key === 'limited' ? { contentClasses: ['Class 9'] } : {}) }, overrideAccess: true })).id
      tok[key] = (await payload.login({ collection: 'users', data: { email, password: PASSWORD } })).token
    }
    const mobile = `7${TAG.slice(-9)}`
    const enquiry = (await payload.create({ collection: 'teacher-enquiries', data: { fullName: 'Study Teacher', mobileNumber: mobile, email: `study-enq-${TAG}@example.com`, highestQualification: 'B.Ed', teachingExperience: '2 years', primarySubject: SUBJECT, classLevel: 'Class 6', teachingLocality: 'Boring Road', preferredAvailability: 'Evenings', agreedToPolicy: true }, overrideAccess: true })).id
    made.enquiries.push(enquiry)
    const profile = (await payload.create({ collection: 'teacher-profiles', data: { name: `Study Teacher ${TAG}`, mobile, primarySubject: SUBJECT, qualification: 'B.Ed', experienceYears: 2, classLevels: 'Class 6', locality: 'Boring Road', availability: 'Evenings', approvalStatus: 'approved', user: uid.teacher, teacherEnquiry: enquiry }, overrideAccess: true })).id
    made.profiles.push(profile)
    const student = (await payload.create({ collection: 'students', data: { name: `Study Student ${TAG}`, phoneNumber: `8${TAG.slice(-9)}`, studentClass: 'Class 6', board: 'CBSE', subjects: [{ subject: SUBJECT }], locality: 'Kankarbagh', preferredTiming: 'Evening', parentName: 'Parent' }, overrideAccess: true })).id
    made.students.push(student)
    made.allocations.push((await payload.create({ collection: 'teacher-allocations', data: { student, teacher: profile, subject: SUBJECT, status: 'active', allocatedBy: uid.admin, allocatedAt: new Date().toISOString() }, overrideAccess: true })).id)
  })

  afterAll(async () => {
    const drop = (collection: string, ids: number[]) => (ids.length ? payload.delete({ collection, where: { id: { in: ids } }, overrideAccess: true }).catch(() => undefined) : undefined)
    await drop('study-materials', made.notes)
    await drop('syllabus-chapters', made.chapters)
    await drop('teacher-allocations', made.allocations)
    await drop('students', made.students)
    await drop('teacher-profiles', made.profiles)
    await drop('teacher-enquiries', made.enquiries)
    await drop('users', Object.values(uid))
  })

  it('rebuilds note HTML from the allow list', () => {
    const dirty = '<h2 onclick="x()">A</h2><script>alert(1)</script><a href="javascript:alert(1)">x</a><img src="x" onerror="y"><img src="https://res.cloudinary.com/a.png" alt="ray &quot;diagram&quot;"><p style="color:red">2 < 3</p><iframe src="https://evil"></iframe><td colspan="2">c</td>'
    const out = cleanNoteHtml(dirty)
    expect(out).not.toMatch(/script|onclick|onerror|javascript:|style=|iframe/i)
    expect(out).toContain('<h2>A</h2>')
    expect(out).toContain('<img src="https://res.cloudinary.com/a.png" alt="ray &quot;diagram&quot;" loading="lazy">')
    expect(out).toContain('2 &lt; 3')
    expect(out).toContain('<td colspan="2">')
    expect(cleanNoteHtml('<img alt="a>b" src="https://x.test/i.png" onload="z">')).toBe('<img src="https://x.test/i.png" alt="a&gt;b" loading="lazy">')
    expect(noteHtml('line one\nline two\n\nnext')).toBe('<p>line one<br>line two</p><p>next</p>')
    expect(youtubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3')).toBe('dQw4w9WgXcQ')
    expect(youtubeId('https://youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ')
    expect(youtubeId('https://vimeo.com/12345')).toBeNull()
  })

  it('keeps the editor formats and nothing else in their attributes', () => {
    const editor = [
      '<h2 style="text-align: center">T</h2>',
      '<p style="text-align: justify; position: fixed"><span style="color: rgb(185, 28, 28); background: url(x)">red</span> <mark data-color="#fef08a" style="background-color: #fef08a; color: inherit">hi</mark> <u>u</u> <code>x</code></p>',
      '<ul data-type="taskList"><li data-checked="true" data-type="taskItem"><label><input type="checkbox" checked="checked"><span></span></label><div><p>done</p></div></li></ul>',
      '<pre><code class="language-js">if (a &lt; b) {}</code></pre>',
      '<img src="https://res.cloudinary.com/a.png" alt="a" data-size="small" data-align="center">',
      '<ol start="3"><li><p>three</p></li></ol>',
      '<table style="min-width: 75px"><colgroup><col style="min-width: 25px"></colgroup><tbody><tr><th colspan="1" rowspan="1"><p>h</p></th></tr></tbody></table>',
    ].join('')
    const out = cleanNoteHtml(editor)
    expect(out).toContain('<h2 style="text-align: center">')
    expect(out).toContain('<p style="text-align: justify">')
    expect(out).toContain('<span style="color: rgb(185, 28, 28)">')
    expect(out).toContain('<mark data-color="#fef08a" style="background-color: #fef08a">')
    expect(out).toContain('<ul data-type="taskList"><li data-type="taskItem" data-checked="true">')
    expect(out).toContain('<pre><code>if (a &lt; b) {}</code></pre>')
    expect(out).toContain('data-size="small" data-align="center" loading="lazy">')
    expect(out).toContain('<ol start="3">')
    expect(out).toContain('<table><tbody><tr><th colspan="1" rowspan="1">')
    expect(out).not.toMatch(/input|label|colgroup|position|url\(|class=|min-width/)
    expect(cleanNoteHtml(out)).toBe(out)
    expect(cleanNoteHtml('<span style="color: red; x: expression(1)">a</span><mark data-color="javascript:1">b</mark>')).toBe('<span>a</span><mark>b</mark>')
  })

  it('opens only for staff with the module and approved teachers', async () => {
    expect((await list(req(null))).status).toBe(401)
    expect((await list(req('finance'))).status).toBe(403)
    expect((await list(req('applicant'))).status).toBe(403)
    expect((await list(req('teacher'))).status).toBe(200)
  })

  it('keeps the chapter list for Content Managers within their classes', async () => {
    const place = { board: 'CBSE', studentClass: 'Class 6', subject: SUBJECT, names: ['The Planets', 'The Moon'] }
    expect((await chapterAdd(req('teacher', 'POST', place))).status).toBe(403)
    expect((await chapterAdd(req('limited', 'POST', place))).status).toBe(403)
    const added = await j(await chapterAdd(req('manager', 'POST', place)))
    expect(added.s).toBe(201)
    made.chapters.push(...added.b.data.docs.map((c: any) => c.id))
    chapterId = added.b.data.docs[0].id
  })

  it('takes a teacher note through review to one published master', async () => {
    expect((await make('teacher', { status: 'published' })).s).toBe(403)
    expect((await make('teacher', { track: 'course', courseCategory: 'Coding', courseName: COURSE })).s).toBe(403)
    const draft = await make('teacher', { chapterTitle: 'the  planets', status: 'pending_review' })
    expect(draft.s).toBe(201)
    // The typed title is matched to the list.
    expect(draft.b.data.doc).toMatchObject({ status: 'pending_review', chapterId, chapterTitle: 'The Planets' })
    const id = draft.b.data.doc.id
    expect((await change('teacher', id, { action: 'approve' })).s).toBe(403)
    expect((await change('limited', id, { action: 'approve' })).s).toBe(403)
    expect((await change('manager', id, { action: 'reject' })).s).toBe(400)
    expect((await change('manager', id, { action: 'reject', rejectionReason: 'Add an example.' })).b.data.doc.status).toBe('rejected')
    // Editing a rejected note without a status puts it back in drafts.
    expect((await change('teacher', id, { summary: 'With an example' })).b.data.doc.status).toBe('draft')
    expect((await change('teacher', id, { action: 'submit' })).b.data.doc.status).toBe('pending_review')
    const approved = await change('manager', id, { action: 'approve' })
    expect(approved.b.data.doc.status).toBe('published')
    publishedId = id
    expect((await change('teacher', id, { title: 'Changed' })).s).toBe(403)
    const own = await mine('teacher', '?mine=true')
    expect(own.docs.map((d: any) => d.id)).toContain(id)
    expect((await make('manager', { status: 'published' })).s).toBe(409)
  })

  it('needs a listed chapter and some content before publishing', async () => {
    expect((await make('manager', { chapterTitle: 'Comets', status: 'published' })).s).toBe(400)
    expect((await make('manager', { chapterTitle: 'The Moon', body: '<p> </p>', status: 'published' })).s).toBe(400)
    expect((await make('manager', { chapterTitle: 'Comets', status: 'draft' })).s).toBe(201)
  })

  it('shows teachers the published notes of their students and hides other drafts', async () => {
    const draft = await make('manager', { chapterTitle: 'The Moon' })
    expect((await read(req('teacher'), ctx(draft.b.data.doc.id))).status).toBe(404)
    const other = await make('manager', { studentClass: 'Class 7', chapterTitle: 'Stars', status: 'draft' })
    const fit = await mine('teacher', '?forMyStudents=true')
    expect(fit.docs.map((d: any) => d.id)).toContain(publishedId)
    expect(fit.docs.map((d: any) => d.id)).not.toContain(other.b.data.doc.id)
    expect(fit.docs[0]).not.toHaveProperty('body')
    expect((await j(await read(req('teacher'), ctx(publishedId)))).b.data.doc.body).toContain('<h2>Planets</h2>')
  })

  it('keeps a Content Manager inside the allocated school classes but not out of courses', async () => {
    expect((await make('limited', { chapterTitle: 'The Moon' })).s).toBe(403)
    expect((await remove(req('limited', 'DELETE'), ctx(publishedId))).status).toBe(403)
    const lesson = await make('limited', { track: 'course', courseCategory: 'Video Editing', courseName: COURSE, chapterNumber: 1, chapterTitle: 'First cut', contentType: 'Video Lesson', body: '', videos: [{ url: 'https://youtu.be/dQw4w9WgXcQ', title: 'Cutting' }], status: 'published' })
    expect(lesson.s).toBe(201)
    expect(lesson.b.data.doc).toMatchObject({ track: 'course', board: '', videoCount: 1, videos: [{ videoId: 'dQw4w9WgXcQ', title: 'Cutting' }] })
    expect((await make('manager', { videos: [{ url: 'https://vimeo.com/1' }] })).s).toBe(400)
  })

  it('serves only published Class 1 to 10 and course material to the public, without author names', async () => {
    const found = await j(await publicList(req(null, 'GET', undefined, `?board=CBSE&studentClass=Class%206&subject=${encodeURIComponent(SUBJECT)}`)))
    expect(found.b.data.docs.map((d: any) => d.id)).toEqual([publishedId])
    expect(JSON.stringify(found.b.data)).not.toMatch(/createdByName|reviewedByName|example\.com/)
    const catalog = (await j(await publicCatalog(req(null)))).b.data
    expect(catalog.courses.map((c: any) => c.courseName)).toContain(COURSE)
    expect(catalog.boards.find((b: any) => b.board === 'CBSE').classes.find((c: any) => c.studentClass === 'Class 6').subjects.map((s: any) => s.name)).toContain(SUBJECT)
    const page = await j(await publicNote(req(null), ctx(publishedId)))
    expect(page.s).toBe(200)
    expect(page.b.data.doc.body).toContain('Eight of them.')
    expect(page.b.data.doc.slug).toBe(`planets-${TAG}-${publishedId}`)
    const kids = await make('admin', { studentClass: 'UKG', chapterTitle: 'Sky', subject: `${SUBJECT} kids` })
    expect((await publicNote(req(null), ctx(kids.b.data.doc.id))).status).toBe(404)
    expect((await publicNote(req(null), ctx(made.notes[1]!))).status).toBe(404)
  })

  it('follows chapter renames, protects used chapters and frees the slot on unpublish', async () => {
    expect((await chapterRename(req('manager', 'PATCH', { name: 'Planets of the Sun' }), ctx(chapterId))).status).toBe(200)
    expect((await j(await read(req('manager'), ctx(publishedId)))).b.data.doc.chapterTitle).toBe('Planets of the Sun')
    expect((await chapterDelete(req('manager', 'DELETE'), ctx(chapterId))).status).toBe(409)
    expect((await change('manager', publishedId, { action: 'draft' })).b.data.doc.status).toBe('draft')
    expect((await publicNote(req(null), ctx(publishedId))).status).toBe(404)
    const next = await make('manager', { chapterTitle: 'Planets of the Sun', status: 'published' })
    expect(next.s).toBe(201)
    expect((await change('manager', publishedId, { action: 'publish' })).s).toBe(409)
  })

  it('counts by status and gives the dashboard numbers to editors only', async () => {
    const data = await mine('manager', `?search=${encodeURIComponent(TAG)}&limit=2`)
    expect(data.docs).toHaveLength(2)
    expect(data.statusCounts.all).toBeGreaterThan(2)
    expect(data.statusCounts.published).toBeGreaterThanOrEqual(2)
    expect((await summary(req('teacher'))).status).toBe(403)
    expect((await j(await summary(req('manager')))).b.data.byCourse.map((c: any) => c.name)).toContain(COURSE)
  })

  it('accepts only real images as note pictures', async () => {
    const send = (who: string, bytes: number[], name: string) => {
      const form = new FormData()
      form.set('purpose', 'study-image')
      form.set('file', new File([new Uint8Array(bytes)], name))
      return upload(new Request('http://localhost:3000/api/uploads', { method: 'POST', headers: { Authorization: `Bearer ${tok[who]}` }, body: form }))
    }
    expect((await send('finance', [0x25, 0x50, 0x44, 0x46, 0x2d], 'a.pdf')).status).toBe(403)
    expect((await send('manager', [0x25, 0x50, 0x44, 0x46, 0x2d], 'a.pdf')).status).toBe(400)

    // With Cloudinary settings the picture goes there; nothing is really sent in this test.
    const folders: string[] = []
    const stream = vi.spyOn(cloudinary.uploader, 'upload_stream').mockImplementation(((options: any, done: any) => {
      folders.push(options.folder)
      return { end: () => done(undefined, { secure_url: 'https://res.cloudinary.com/demo/study.png' }) }
    }) as any)
    vi.stubEnv('CLOUDINARY_CLOUD_NAME', 'demo')
    vi.stubEnv('CLOUDINARY_API_KEY', 'test-key')
    vi.stubEnv('CLOUDINARY_API_SECRET', 'test-secret')
    try {
      const sent = await j(await send('manager', [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0], 'ray.png'))
      expect(sent.s).toBe(201)
      expect(sent.b.data.url).toBe('https://res.cloudinary.com/demo/study.png')
      expect(folders[0]).toMatch(/\/study-materials$/)
    } finally {
      vi.unstubAllEnvs()
      stream.mockRestore()
    }
  })

  it('writes articles with a readable address, practice questions and an access setting', async () => {
    const GEO = `Geology ${TAG}`
    const place = { board: 'CBSE', studentClass: 'Class 7', subject: GEO }
    const added = await j(await chapterAdd(req('manager', 'POST', { ...place, names: ['Rocks', 'Minerals', 'Fossils'] })))
    made.chapters.push(...added.b.data.docs.map((c: any) => c.id))
    const art = (extra: object = {}) => make('manager', { ...place, title: `Rocks ${TAG}`, chapterNumber: 1, chapterTitle: 'Rocks', ...extra })
    const questions = [
      { type: 'mcq', text: 'Which rock is igneous?', options: ['Granite', 'Marble', 'Slate'], answer: 'Granite', hint: 'Cooled magma' },
      { type: 'short', text: 'Name one use of limestone.' },
      { type: 'long', text: 'Describe the rock cycle.', answer: 'Rocks change form.' },
    ]

    // Questions must be well formed.
    expect((await art({ questions: [{ type: 'mcq', text: 'One option only?', options: ['A'] }] })).s).toBe(400)
    expect((await art({ questions: [{ type: 'essay', text: 'x' }] })).s).toBe(400)
    expect((await art({ learnPoints: 5 })).s).toBe(400)

    const first = await art({ status: 'published', intro: 'Rocks are everywhere.', learnPoints: ['Types of rock', 'The rock cycle'], keyPoints: ['Three types'], questions, metaTitle: 'Class 7 Rocks Notes', focusKeyword: 'class 7 rocks', body: '<p>' + 'word '.repeat(450) + '</p>' })
    expect(first.s).toBe(201)
    const doc = first.b.data.doc
    expect(doc).toMatchObject({ access: 'public', webPath: `/study-material/cbse/class-7/geology-${TAG}/chapter-1-rocks`, intro: 'Rocks are everywhere.', learnPoints: ['Types of rock', 'The rock cycle'], keyPoints: ['Three types'], metaTitle: 'Class 7 Rocks Notes', focusKeyword: 'class 7 rocks' })
    expect(doc.readingMinutes).toBeGreaterThanOrEqual(2)
    expect(doc.questions).toHaveLength(3)
    expect(doc.questions[0]).toMatchObject({ type: 'mcq', options: ['Granite', 'Marble', 'Slate'], answer: 'Granite' })
    expect(doc.questions[1]).toMatchObject({ type: 'short', options: [], answer: '' })

    // The same web address cannot be used twice in a class.
    expect((await make('manager', { ...place, title: 'Fossils', chapterTitle: 'Fossils', urlSlug: 'chapter-1-rocks', status: 'published' })).s).toBe(409)

    // Teachers write the text but never the access setting, address or search fields.
    const teacherNote = await make('teacher', { ...place, subject: SUBJECT, studentClass: 'Class 6', chapterTitle: 'The Moon', access: 'private', urlSlug: 'mine', metaTitle: 'x', focusKeyword: 'y', questions: [questions[1]] })
    expect(teacherNote.s).toBe(201)
    expect(teacherNote.b.data.doc).toMatchObject({ access: 'public', urlSlug: 'the-moon', metaTitle: '', focusKeyword: '' })
    expect(teacherNote.b.data.doc.questions).toHaveLength(1)

    // Public: by address, with last updated, neighbours and no author names.
    const query = `?board=cbse&studentClass=class-7&subject=geology-${TAG}&slug=chapter-1-rocks`
    const page = await j(await publicByPath(req(null, 'GET', undefined, query)))
    expect(page.s).toBe(200)
    expect(page.b.data.doc).toMatchObject({ id: doc.id, path: doc.webPath, subjectSlug: `geology-${TAG}` })
    expect(page.b.data.doc.lastUpdated).toBeTruthy()
    expect(page.b.data.prev).toBeNull()
    expect(page.b.data.next).toBeNull()
    expect(JSON.stringify(page.b.data)).not.toMatch(/createdByName|reviewedByName|example.com/)
    expect((await publicByPath(req(null, 'GET', undefined, query.replace('chapter-1-rocks', 'nope')))).status).toBe(404)
    expect((await publicByPath(req(null, 'GET', undefined, query.replace('class-7', 'ukg')))).status).toBe(404)

    // Private notes stay out of every public route and count.
    const secret = await make('manager', { ...place, title: `Minerals ${TAG}`, chapterNumber: 2, chapterTitle: 'Minerals', access: 'private', status: 'published' })
    expect(secret.s).toBe(201)
    expect(secret.b.data.doc.access).toBe('private')
    const listed = await j(await publicList(req(null, 'GET', undefined, `?board=CBSE&studentClass=Class%207&subject=${encodeURIComponent(GEO)}`)))
    expect(listed.b.data.docs.map((d: any) => d.id)).toEqual([doc.id])
    expect((await publicNote(req(null), ctx(secret.b.data.doc.id))).status).toBe(404)
    expect((await publicByPath(req(null, 'GET', undefined, query.replace('chapter-1-rocks', 'chapter-2-minerals')))).status).toBe(404)
    // Neighbours skip it too.
    expect((await j(await publicByPath(req(null, 'GET', undefined, query)))).b.data.next).toBeNull()
    const counts = (await j(await summary(req('manager')))).b.data
    expect(counts.privateCount).toBeGreaterThanOrEqual(1)
    expect((await mine('manager', `?access=private&search=${TAG}`)).docs.map((d: any) => d.id)).toContain(secret.b.data.doc.id)

    // Making it public later adds it to the chain.
    expect((await change('manager', secret.b.data.doc.id, { access: 'public' })).b.data.doc.access).toBe('public')
    const chain = await j(await publicByPath(req(null, 'GET', undefined, query)))
    expect(chain.b.data.next).toMatchObject({ path: `/study-material/cbse/class-7/geology-${TAG}/chapter-2-minerals` })
    expect((await j(await publicByPath(req(null, 'GET', undefined, query.replace('chapter-1-rocks', 'chapter-2-minerals'))))).b.data.prev).toMatchObject({ path: doc.webPath })
  })
})
