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
import { GET as publicBook } from '@/app/api/public/study-materials/book/route'
import { GET as books } from '@/app/api/study-materials/books/route'
import { GET as bookDetail } from '@/app/api/study-materials/books/detail/route'
import { PATCH as reorder } from '@/app/api/study-materials/books/order/route'
import { PATCH as bookThumb } from '@/app/api/study-materials/books/info/route'
import { DELETE as courseDelete, GET as courses, PATCH as courseEdit, POST as courseAdd } from '@/app/api/study-materials/courses/route'
import { GET as courseDetail } from '@/app/api/study-materials/courses/detail/route'
import { PATCH as courseOrder } from '@/app/api/study-materials/courses/order/route'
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
    await payload.delete({ collection: 'study-courses', where: { courseName: { contains: TAG } }, overrideAccess: true }).catch(() => undefined)
    await payload.delete({ collection: 'study-books', where: { subject: { contains: TAG } }, overrideAccess: true }).catch(() => undefined)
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

  it('builds a book of chapters and topics, one public page per topic, with practice questions and access', async () => {
    const GEO = `Geology ${TAG}`
    const place = { board: 'CBSE', studentClass: 'Class 7', subject: GEO }
    const slug = `geology-${TAG}`
    const added = await j(await chapterAdd(req('manager', 'POST', { ...place, names: ['Rocks', 'Minerals', 'Fossils'] })))
    made.chapters.push(...added.b.data.docs.map((c: any) => c.id))
    const [rocks, minerals, fossils] = added.b.data.docs.map((c: any) => c.id)
    const topic = (title: string, chapterTitle: string, extra: object = {}) => make('manager', { ...place, title, chapterTitle, status: 'published', body: `<p>${title} text. ${'word '.repeat(450)}</p>`, ...extra })
    const questions = [
      { type: 'mcq', text: 'Which rock is igneous?', options: ['Granite', 'Marble', 'Slate'], answer: 'Granite', hint: 'Cooled magma' },
      { type: 'short', text: 'Name one use of limestone.' },
      { type: 'long', text: 'Describe the rock cycle.', answer: 'Rocks change form.' },
    ]

    // Questions and addresses are checked.
    expect((await topic('Bad one', 'Rocks', { questions: [{ type: 'mcq', text: 'One option only?', options: ['A'] }] })).s).toBe(400)
    expect((await topic('Bad two', 'Rocks', { questions: [{ type: 'essay', text: 'x' }] })).s).toBe(400)
    expect((await topic('Bad three', 'Rocks', { learnPoints: 5 })).s).toBe(400)
    expect((await topic('Bad four', 'Rocks', { urlSlug: 'practice-questions' })).s).toBe(400)
    expect((await topic('Practice Questions', 'Rocks')).s).toBe(400)

    const first = await topic('Types of rock', 'Rocks', { intro: 'Rocks are everywhere.', learnPoints: ['Three types'], keyPoints: ['Igneous, sedimentary, metamorphic'], questions, metaTitle: 'Class 7 Rocks Notes', focusKeyword: 'class 7 rocks' })
    expect(first.s).toBe(201)
    const doc = first.b.data.doc
    expect(doc).toMatchObject({ access: 'public', chapterNumber: 1, topicOrder: 1, webPath: `/study-material/cbse/class-7/${slug}/chapter-1/types-of-rock`, metaTitle: 'Class 7 Rocks Notes' })
    expect(doc.readingMinutes).toBeGreaterThanOrEqual(2)
    expect(doc.questions[0]).toMatchObject({ type: 'mcq', options: ['Granite', 'Marble', 'Slate'], answer: 'Granite' })
    const second = await topic('The rock cycle', 'Rocks', { questions: [questions[1]] })
    expect(second.b.data.doc).toMatchObject({ chapterNumber: 1, topicOrder: 2 })
    // The same topic cannot be published twice in a chapter.
    expect((await topic('Types of rock', 'Rocks')).s).toBe(409)
    // Teachers write the text but never the access setting, address or search fields.
    const teacherTopic = await make('teacher', { ...place, subject: SUBJECT, studentClass: 'Class 6', chapterTitle: 'The Moon', access: 'private', urlSlug: 'mine', metaTitle: 'x', focusKeyword: 'y' })
    expect(teacherTopic.b.data.doc).toMatchObject({ access: 'public', metaTitle: '', focusKeyword: '' })
    expect(teacherTopic.b.data.doc.urlSlug).not.toBe('mine')

    const secret = await topic('Mineral basics', 'Minerals', { access: 'private' })
    expect(secret.b.data.doc).toMatchObject({ access: 'private', chapterNumber: 2 })
    const last = await topic('Fossil clues', 'Fossils')
    expect(last.b.data.doc).toMatchObject({ chapterNumber: 3, webPath: `/study-material/cbse/class-7/${slug}/chapter-3/fossil-clues` })

    // The public menu: private topics and empty chapters are hidden, numbers stay true.
    const query = (extra = '') => `?board=cbse&studentClass=class-7&subject=${slug}${extra}`
    const menu = (await j(await publicBook(req(null, 'GET', undefined, query())))).b.data
    expect(menu.book).toMatchObject({ title: `CBSE Class 7 ${GEO}`, path: `/study-material/cbse/class-7/${slug}`, topicCount: 3 })
    expect(menu.chapters.map((c: any) => [c.number, c.title, c.topics.map((t: any) => t.title), c.practice?.count ?? 0])).toEqual([
      [1, 'Rocks', ['Types of rock', 'The rock cycle'], 4],
      [3, 'Fossils', ['Fossil clues'], 0],
    ])
    expect(JSON.stringify(menu)).not.toMatch(/Mineral|createdByName|example\.com/)

    // One page per topic with neighbours in reading order: topics, then the chapter's practice page, then the next chapter.
    const page = async (chapter: string, name?: string) => j(await publicByPath(req(null, 'GET', undefined, query(`&chapter=${chapter}${name ? `&slug=${name}` : ''}`))))
    const one = await page('chapter-1', 'types-of-rock')
    expect(one.s).toBe(200)
    expect(one.b.data).toMatchObject({ kind: 'topic', doc: { id: doc.id, path: doc.webPath }, chapter: { number: 1, title: 'Rocks' }, prev: null })
    expect(one.b.data.next).toMatchObject({ kind: 'topic', title: 'The rock cycle' })
    expect(JSON.stringify(one.b.data)).not.toMatch(/createdByName|reviewedByName|example\.com/)
    const cycle = await page('chapter-1', 'the-rock-cycle')
    expect(cycle.b.data.next).toMatchObject({ kind: 'practice', path: `/study-material/cbse/class-7/${slug}/chapter-1/practice-questions` })
    const practice = await page('chapter-1', 'practice-questions')
    expect(practice.b.data.kind).toBe('practice')
    expect(practice.b.data.practice.items.map((i: any) => [i.topicTitle, i.questions.length])).toEqual([['Types of rock', 3], ['The rock cycle', 1]])
    expect(practice.b.data.next).toMatchObject({ kind: 'topic', title: 'Fossil clues' })
    expect((await page('chapter-3', 'practice-questions')).s).toBe(404)
    expect((await page('chapter-1')).b.data.kind).toBe('chapter')
    // Private, missing and out-of-range pages are 404.
    expect((await page('chapter-2', 'mineral-basics')).s).toBe(404)
    expect((await page('chapter-1', 'nope')).s).toBe(404)
    expect((await publicByPath(req(null, 'GET', undefined, query('&chapter=chapter-1&slug=types-of-rock').replace('class-7', 'ukg')))).status).toBe(404)
    expect((await publicNote(req(null), ctx(secret.b.data.doc.id))).status).toBe(404)
    // The old page by number still answers for a public topic and now carries its book.
    const byId = (await j(await publicNote(req(null), ctx(doc.id)))).b.data
    expect(byId.book.path).toBe(`/study-material/cbse/class-7/${slug}`)
    expect(byId.related.length).toBe(3)

    // Making the private topic public puts its chapter into the menu.
    expect((await change('manager', secret.b.data.doc.id, { access: 'public' })).b.data.doc.access).toBe('public')
    expect((await j(await publicBook(req(null, 'GET', undefined, query())))).b.data.chapters.map((c: any) => c.number)).toEqual([1, 2, 3])

    // Book screens: editors see everything with progress; a teacher without such students sees nothing.
    const list = (await j(await books(req('manager', 'GET', undefined, '/books')))).b.data.docs.find((b: any) => b.subject === GEO)
    expect(list).toMatchObject({ chapterCount: 3, topicCount: 4, published: 4, emptyChapters: 0, progress: 100, canManage: true })
    expect((await j(await books(req('teacher', 'GET', undefined, '/books')))).b.data.docs.map((b: any) => b.subject)).not.toContain(GEO)
    const detail = (query: string) => bookDetail(req('manager', 'GET', undefined, query))
    const tree = (await j(await detail(`?board=CBSE&studentClass=Class%207&subject=${encodeURIComponent(GEO)}`))).b.data
    expect(tree.chapters.map((c: any) => [c.number, c.topics.map((t: any) => t.title)])).toEqual([[1, ['Types of rock', 'The rock cycle']], [2, ['Mineral basics']], [3, ['Fossil clues']]])
    expect(tree.chapters[0].practice).toHaveLength(2)
    expect((await bookDetail(req('teacher', 'GET', undefined, `?board=CBSE&studentClass=Class%207&subject=${encodeURIComponent(GEO)}`))).status).toBe(404)
    expect((await bookDetail(req('manager', 'GET', undefined, '?board=CBSE&studentClass=Class%2011&subject=Maths'))).status).toBe(400)

    // Reordering: only editors, the full set of ids, and addresses follow the new numbers.
    const orderTopics = async (who: string, topicIds: number[]) => j(await reorder(req(who, 'PATCH', { chapterId: rocks, topicIds }), ctx(0)))
    expect((await orderTopics('teacher', [second.b.data.doc.id, doc.id])).s).toBe(403)
    expect((await orderTopics('manager', [doc.id])).s).toBe(400)
    expect((await orderTopics('manager', [second.b.data.doc.id, doc.id])).s).toBe(200)
    expect((await page('chapter-1', 'the-rock-cycle')).b.data.prev).toBeNull()
    expect((await j(await reorder(req('manager', 'PATCH', { ...place, chapterIds: [fossils, rocks] }), ctx(0)))).s).toBe(400)
    expect((await j(await reorder(req('manager', 'PATCH', { ...place, chapterIds: [fossils, minerals, rocks] }), ctx(0)))).s).toBe(200)
    expect((await page('chapter-3', 'types-of-rock')).b.data.doc.path).toBe(`/study-material/cbse/class-7/${slug}/chapter-3/types-of-rock`)
    expect((await page('chapter-1', 'fossil-clues')).b.data.doc.path).toBe(`/study-material/cbse/class-7/${slug}/chapter-1/fossil-clues`)
    expect((await page('chapter-1', 'types-of-rock')).s).toBe(404)
    expect((await j(await read(req('manager'), ctx(doc.id)))).b.data.doc).toMatchObject({ chapterNumber: 3, webPath: `/study-material/cbse/class-7/${slug}/chapter-3/types-of-rock` })
    // A teacher sees the book of their student's class, board and subject, published topics only, with answers.
    const mineBooks = (await j(await books(req('teacher', 'GET', undefined, '/books')))).b.data.docs
    expect(mineBooks.find((b: any) => b.subject === SUBJECT)).toMatchObject({ studentClass: 'Class 6', canManage: false })
    const teacherTree = (await j(await bookDetail(req('teacher', 'GET', undefined, `?board=CBSE&studentClass=Class%206&subject=${encodeURIComponent(SUBJECT)}`)))).b.data
    expect(teacherTree.chapters.flatMap((c: any) => c.topics.map((t: any) => t.status))).toEqual(expect.arrayContaining(['published']))
    expect(teacherTree.chapters.flatMap((c: any) => c.topics.map((t: any) => t.status)).every((x: string) => x === 'published')).toBe(true)
    expect((await j(await reorder(req('teacher', 'PATCH', { ...place, chapterIds: [fossils, minerals, rocks] }), ctx(0)))).s).toBe(403)
    // The book picture: editors set it, everyone sees it, empty brings back the default.
    const cover = 'https://res.cloudinary.com/demo/image/upload/cover.png'
    expect((await j(await bookThumb(req('teacher', 'PATCH', { ...place, thumbnail: cover }), ctx(0)))).s).toBe(403)
    expect((await j(await bookThumb(req('manager', 'PATCH', { ...place, thumbnail: 'javascript:alert(1)' }), ctx(0)))).s).toBe(400)
    expect((await j(await bookThumb(req('manager', 'PATCH', { ...place, thumbnail: cover }), ctx(0)))).s).toBe(200)
    expect((await j(await bookThumb(req('manager', 'PATCH', { ...place, thumbnail: cover + '?v=2' }), ctx(0)))).s).toBe(200)
    expect((await j(await books(req('manager', 'GET', undefined, '/books')))).b.data.docs.find((b: any) => b.subject === GEO).thumbnail).toBe(cover + '?v=2')
    expect((await j(await bookDetail(req('manager', 'GET', undefined, `?board=CBSE&studentClass=Class%207&subject=${encodeURIComponent(GEO)}`)))).b.data.book.thumbnail).toBe(cover + '?v=2')
    expect((await j(await publicBook(req(null, 'GET', undefined, `?board=cbse&studentClass=class-7&subject=${slug}`)))).b.data.book.thumbnail).toBe(cover + '?v=2')
    expect((await j(await bookThumb(req('manager', 'PATCH', { ...place, description: 'x'.repeat(401) }), ctx(0)))).s).toBe(400)
    expect((await j(await bookThumb(req('manager', 'PATCH', { ...place }), ctx(0)))).s).toBe(400)
    expect((await j(await bookThumb(req('manager', 'PATCH', { ...place, description: '  Rocks, minerals and fossils.  ' }), ctx(0)))).s).toBe(200)
    const mine = (await j(await books(req('manager', 'GET', undefined, '/books')))).b.data.docs.find((b: any) => b.subject === GEO)
    expect(mine).toMatchObject({ description: 'Rocks, minerals and fossils.', thumbnail: cover + '?v=2' })
    expect((await j(await publicBook(req(null, 'GET', undefined, `?board=cbse&studentClass=class-7&subject=${slug}`)))).b.data.book.description).toBe('Rocks, minerals and fossils.')
    expect((await j(await bookThumb(req('manager', 'PATCH', { ...place, thumbnail: '' }), ctx(0)))).s).toBe(200)
    expect((await j(await books(req('manager', 'GET', undefined, '/books')))).b.data.docs.find((b: any) => b.subject === GEO).thumbnail).toBeNull()
    // Deleting an unused chapter closes the gap in the numbers.
    const extra = (await j(await chapterAdd(req('manager', 'POST', { ...place, names: ['Volcanoes'] })))).b.data.docs[0].id
    made.chapters.push(extra)
    expect((await chapterDelete(req('manager', 'DELETE'), ctx(extra))).status).toBe(200)
  })

  it('keeps online courses as separate collections of ordered lessons', async () => {
    const NAME = `C Language ${TAG}`
    const q = (extra = '') => `?courseName=${encodeURIComponent(NAME)}${extra}`
    // Only editors make collections; a name and a category are needed; the same name twice is a clash.
    expect((await j(await courseAdd(req('teacher', 'POST', { courseName: NAME, courseCategory: 'Coding' })))).s).toBe(403)
    expect((await j(await courseAdd(req('manager', 'POST', { courseName: NAME })))).s).toBe(400)
    expect((await j(await courseAdd(req('manager', 'POST', { courseName: NAME, courseCategory: 'Coding', description: 'Learn C from zero.' })))).s).toBe(201)
    expect((await j(await courseAdd(req('manager', 'POST', { courseName: NAME.toUpperCase(), courseCategory: 'Coding' })))).s).toBe(409)
    expect((await j(await courses(req('teacher')))).s).toBe(403)
    const listed = (await j(await courses(req('manager')))).b.data.docs.find((c: any) => c.courseName === NAME)
    expect(listed).toMatchObject({ courseCategory: 'Coding', description: 'Learn C from zero.', lessonCount: 0, thumbnail: null })
    // Lessons are added to the end, one after the other.
    const lesson = async (title: string, extra: object = {}) => {
      const res = await make('manager', { track: 'course', courseCategory: 'Coding', courseName: NAME, chapterTitle: title, title, contentType: 'Chapter Notes', status: 'published', ...extra })
      expect(res.s).toBe(201)
      return res.b.data.doc.id as number
    }
    const a = await lesson('Hello World')
    const b = await lesson('Variables')
    const c = await lesson('Loops', { status: 'draft' })
    const detail = async () => (await j(await courseDetail(req('manager', 'GET', undefined, q())))).b.data
    let d = await detail()
    expect(d.lessons.map((l: any) => [l.number, l.chapterTitle])).toEqual([[1, 'Hello World'], [2, 'Variables'], [3, 'Loops']])
    expect(d.totals).toEqual({ lessons: 3, published: 2 })
    expect(d.course).toMatchObject({ lessonCount: 3, published: 2, draft: 1, progress: 67 })
    // Reordering: editors only, every lesson once; numbers follow.
    const order = async (who: string, lessonIds: number[]) => j(await courseOrder(req(who, "PATCH", { courseName: NAME, lessonIds }), ctx(0)))
    expect((await order('teacher', [c, b, a])).s).toBe(403)
    expect((await order('manager', [c, b])).s).toBe(400)
    expect((await order('manager', [c, a, b])).s).toBe(200)
    d = await detail()
    expect(d.lessons.map((l: any) => [l.number, l.chapterTitle])).toEqual([[1, 'Loops'], [2, 'Hello World'], [3, 'Variables']])
    expect((await j(await read(req('manager'), ctx(a)))).b.data.doc.chapterNumber).toBe(2)
    // Description and picture.
    const cover = 'https://res.cloudinary.com/demo/image/upload/c.png'
    expect((await j(await courseEdit(req('manager', 'PATCH', { courseName: NAME, thumbnail: 'javascript:x' })))).s).toBe(400)
    expect((await j(await courseEdit(req('manager', 'PATCH', { courseName: NAME })))).s).toBe(400)
    expect((await j(await courseEdit(req('manager', 'PATCH', { courseName: NAME, thumbnail: cover })))).s).toBe(200)
    expect((await detail()).course).toMatchObject({ thumbnail: cover, description: 'Learn C from zero.' })
    expect((await j(await courseDetail(req('manager', 'GET', undefined, '?courseName=Nothing')))).s).toBe(404)
    // A collection with lessons cannot be deleted; an empty one can.
    expect((await j(await courseDelete(req('manager', 'DELETE', undefined, q())))).s).toBe(409)
    const EMPTY = `Empty ${TAG}`
    expect((await j(await courseAdd(req('manager', 'POST', { courseName: EMPTY, courseCategory: 'Coding' })))).s).toBe(201)
    expect((await j(await courseDelete(req('manager', 'DELETE', undefined, `?courseName=${encodeURIComponent(EMPTY)}`)))).s).toBe(200)
  })
})
