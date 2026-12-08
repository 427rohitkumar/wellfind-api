/**
 * Study books: a book is one board + class + subject; its chapters are the shared chapter list (same names
 * as the question papers), and each chapter holds topics, which are study notes. Every topic is its own page.
 * The practice questions of a chapter's topics are also shown together as the chapter's last entry.
 */
import type { Payload } from 'payload'
import { PUBLIC_STUDY_CLASSES, STUDY_BOARDS } from '@/collections/StudyMaterials'
import { ACADEMIC_CLASSES } from '@/collections/QuestionPapers'
import { readQuestions, slugify } from '@/lib/studyArticle'
import { paperFits, subjectKey } from '@/lib/syllabus'
import { parsePositiveIntId } from '@/lib/studentValidation'
import { ServiceError } from '@/services/studentService'
import { listChapters } from '@/services/syllabusService'
import {
  PUBLIC_WHERE,
  RESERVED_SLUG,
  accessOf,
  assertManage,
  bad,
  byChapter,
  canManage,
  denied,
  findDocs,
  isEditor,
  isPublic,
  load,
  noteContent,
  norm,
  publicItem,
  relId,
  serializeStudyMaterial,
  slugOf,
  studentPlaces,
  subjectSlugOf,
  trackOf,
  webPath,
  type Doc,
  type StudyActor,
} from '@/services/studyMaterialService'

type Place = { board: string; studentClass: string; subject: string }

const SCHOOL = [{ track: { not_equals: 'course' } }]
/** Everything but the note text; questions are kept because books show and count them. */
const NO_BODY = { select: { body: false } }

const byTopic = (a: Doc, b: Doc) => (a.topicOrder ?? 9999) - (b.topicOrder ?? 9999) || a.id - b.id
const inPlace = (d: Doc, place: Place) => d.board === place.board && d.studentClass === place.studentClass && subjectKey(d.subject) === subjectKey(place.subject)
const placeKey = (p: Place) => `${p.board}|${p.studentClass}|${subjectKey(p.subject)}`
const bookPath = (p: Place) => `/study-material/${slugify(p.board)}/${slugify(p.studentClass)}/${slugify(subjectKey(p.subject)) || 'subject'}`
const bookTitle = (p: Place) => `${p.board} ${p.studentClass} ${p.subject}`
/* ------------------------------ Book picture ------------------------------ */

async function bookRows(payload: Payload, where: Doc[] = []): Promise<Doc[]> {
  const { docs } = await (payload as any).find({ collection: 'study-books', where: { and: where }, limit: 2000, pagination: false, depth: 0, overrideAccess: true })
  return docs as Doc[]
}

type BookExtra = { thumbnail: string | null; description: string }
const NO_EXTRA: BookExtra = { thumbnail: null, description: '' }

/** The cover picture and description of each book, by book key. A book without a picture shows the default cover. */
async function bookExtras(payload: Payload): Promise<Map<string, BookExtra>> {
  const map = new Map<string, BookExtra>()
  for (const r of await bookRows(payload)) map.set(placeKey({ board: r.board, studentClass: r.studentClass, subject: r.subject }), { thumbnail: r.thumbnail ? String(r.thumbnail) : null, description: String(r.description || '') })
  return map
}

const classRank = (c: string) => (ACADEMIC_CLASSES as readonly string[]).indexOf(c)

async function placeDocs(payload: Payload, place: Place, where: Doc[]): Promise<Doc[]> {
  const { docs } = await findDocs(payload, [...SCHOOL, { board: { equals: place.board } }, { studentClass: { equals: place.studentClass } }, ...where], { limit: 5000, pagination: false, ...NO_BODY })
  return docs.filter((d) => inPlace(d, place))
}

/** The book's chapters in order, each with its topics; chapter numbers are positions in the whole list. */
function groupChapters(list: { id: number; name: string }[], docs: Doc[]) {
  const names: { id: number | null; title: string }[] = list.map((c) => ({ id: c.id, title: c.name }))
  const known = new Set(names.map((n) => norm(n.title)))
  for (const d of [...docs].sort(byChapter)) {
    const title = String(d.chapterTitle || '')
    if (title && !known.has(norm(title))) {
      known.add(norm(title))
      names.push({ id: null, title })
    }
  }
  return names.map((c, i) => ({ id: c.id, number: i + 1, title: c.title, topics: docs.filter((d) => norm(d.chapterTitle) === norm(c.title)).sort(byTopic) }))
}

const questionsOf = (d: Doc) => readQuestions(d.questions)

/* ------------------------------ Keeping numbers true ------------------------------ */

/**
 * After chapters are reordered or deleted, each topic's stored chapter number and web address follow the
 * chapter's new place. Addresses are cleared first so two topics can swap places without a clash.
 */
export async function syncBook(payload: Payload, placeLike: Doc) {
  const place: Place = { board: String(placeLike.board), studentClass: String(placeLike.studentClass), subject: String(placeLike.subject) }
  const list = await listChapters(payload, new URLSearchParams(place))
  const docs = await placeDocs(payload, place, [])
  const moved: { doc: Doc; number: number }[] = []
  for (const d of docs) {
    const at = list.findIndex((c) => c.id === relId(d.chapter))
    if (at >= 0 && Number(d.chapterNumber) !== at + 1) moved.push({ doc: d, number: at + 1 })
  }
  const update = (id: number, data: Doc) => (payload as any).update({ collection: 'study-materials', id, data, depth: 0, overrideAccess: true })
  for (const { doc } of moved) if (doc.publishedPath) await update(doc.id, { publishedPath: null })
  for (const { doc, number } of moved) {
    const next = { ...doc, chapterNumber: number }
    await update(doc.id, { chapterNumber: number, ...(doc.status === 'published' && doc.publishedPath ? { publishedPath: webPath(next).replace('/study-material/', '') } : {}) })
  }
  return { changed: moved.length }
}

/* ------------------------------ Public website ------------------------------ */

type PublicBook = { place: Place; chapters: ReturnType<typeof groupChapters>; docs: Doc[]; extra: BookExtra }

async function publicBookData(payload: Payload, place: Place, preloaded?: Doc[]): Promise<PublicBook> {
  const [list, docs, covers] = await Promise.all([
    listChapters(payload, new URLSearchParams(place)),
    preloaded ? Promise.resolve(preloaded.filter((d) => inPlace(d, place))) : placeDocs(payload, place, PUBLIC_WHERE),
    bookExtras(payload),
  ])
  return { place, docs, chapters: groupChapters(list, docs), extra: covers.get(placeKey(place)) || NO_EXTRA }
}

const topicEntry = (d: Doc) => ({ id: d.id as number, title: d.title as string, summary: (d.summary as string) || '', readingMinutes: (d.readingMinutes as number) ?? null, path: webPath(d) })

function menu(book: PublicBook) {
  const base = bookPath(book.place)
  return book.chapters
    .filter((c) => c.topics.length)
    .map((c) => {
      const count = c.topics.reduce((sum, d) => sum + questionsOf(d).length, 0)
      const path = `${base}/chapter-${c.number}`
      return { number: c.number, title: c.title, path, topics: c.topics.map(topicEntry), practice: count ? { path: `${path}/${RESERVED_SLUG}`, count } : null }
    })
}

type Neighbour = { kind: 'topic' | 'practice'; title: string; chapterTitle: string; chapterNumber: number | null; path: string }

/** Reading order: each chapter's topics, then its practice page. */
function readingOrder(chapters: ReturnType<typeof menu>): (Neighbour & { id: number | null })[] {
  return chapters.flatMap((c) => [
    ...c.topics.map((t) => ({ id: t.id as number | null, kind: 'topic' as const, title: t.title, chapterTitle: c.title, chapterNumber: c.number, path: t.path })),
    ...(c.practice ? [{ id: null, kind: 'practice' as const, title: `Practice Questions: ${c.title}`, chapterTitle: c.title, chapterNumber: c.number, path: c.practice.path }] : []),
  ])
}

const bookInfo = (book: PublicBook) => ({
  title: bookTitle(book.place),
  board: book.place.board,
  studentClass: book.place.studentClass,
  subject: book.place.subject,
  subjectSlug: slugify(subjectKey(book.place.subject)) || 'subject',
  path: bookPath(book.place),
  thumbnail: book.extra.thumbnail,
  description: book.extra.description,
})

const neighbours = (order: ReturnType<typeof readingOrder>, at: number) => {
  const pick = (n?: (typeof order)[number]): Neighbour | null => (n ? { kind: n.kind, title: n.title, chapterTitle: n.chapterTitle, chapterNumber: n.chapterNumber, path: n.path } : null)
  return { prev: at > 0 ? pick(order[at - 1]) : null, next: at >= 0 ? pick(order[at + 1]) : null }
}

/** Resolves the board, class and subject of a web address; `null` when no public topic is there. */
async function bookFromSlugs(payload: Payload, sp: URLSearchParams): Promise<PublicBook | null> {
  const board = STUDY_BOARDS.find((b) => slugify(b) === sp.get('board'))
  const studentClass = PUBLIC_STUDY_CLASSES.find((c) => slugify(c) === sp.get('studentClass'))
  const subject = sp.get('subject') || ''
  if (!board || !studentClass || !subject) return null
  const { docs } = await findDocs(payload, [...PUBLIC_WHERE, ...SCHOOL, { board: { equals: board } }, { studentClass: { equals: studentClass } }], { limit: 5000, pagination: false, ...NO_BODY })
  const mine = docs.filter((d) => subjectSlugOf(d) === subject)
  if (!mine.length) return null
  return publicBookData(payload, { board, studentClass, subject: String(mine[0].subject) }, docs)
}

/** The whole book as a menu: chapters with their public topics and practice pages. */
export async function publicBook(payload: Payload, sp: URLSearchParams) {
  const book = await bookFromSlugs(payload, sp)
  if (!book) throw new ServiceError('Study material not found.', 404)
  return { book: { ...bookInfo(book), topicCount: book.docs.length }, chapters: menu(book) }
}

/** One page of a book: /<board>/<class>/<subject>/<chapter-n>[/<topic or practice-questions>]. */
export async function publicNoteByPath(payload: Payload, sp: URLSearchParams) {
  const book = await bookFromSlugs(payload, sp)
  const chapterSeg = sp.get('chapter') || ''
  const slug = sp.get('slug') || ''
  const chapters = book ? menu(book) : []
  const chapter = chapters.find((c) => `chapter-${c.number}` === chapterSeg)
  if (!book || !chapter) throw new ServiceError('Study material not found.', 404)
  const order = readingOrder(chapters)
  const chapterInfo = { number: chapter.number, title: chapter.title, path: chapter.path, topics: chapter.topics, practice: chapter.practice }
  const common = { book: bookInfo(book), chapter: chapterInfo }

  if (!slug) return { kind: 'chapter' as const, ...common, ...neighbours(order, order.findIndex((n) => n.path === chapter.topics[0]?.path)) }
  if (slug === RESERVED_SLUG) {
    if (!chapter.practice) throw new ServiceError('Study material not found.', 404)
    const topics = book.chapters.find((c) => c.number === chapter.number)!.topics
    const items = topics.map((d) => ({ topicId: d.id as number, topicTitle: d.title as string, topicPath: webPath(d), questions: questionsOf(d) })).filter((i) => i.questions.length)
    return { kind: 'practice' as const, ...common, practice: { items }, ...neighbours(order, order.findIndex((n) => n.path === chapter.practice!.path)) }
  }
  const found = book.chapters.find((c) => c.number === chapter.number)!.topics.find((d) => slugOf(d) === slug)
  if (!found) throw new ServiceError('Study material not found.', 404)
  const doc = await load(payload, found.id)
  return { kind: 'topic' as const, ...common, doc: { ...publicItem(doc), ...noteContent(doc) }, ...neighbours(order, order.findIndex((n) => n.id === found.id)) }
}

/** A course lesson with the other lessons of its course, the way the old reading page expects it. */
async function courseResponse(payload: Payload, doc: Doc) {
  const { docs } = await findDocs(payload, [...PUBLIC_WHERE, { track: { equals: 'course' } }, { courseName: { equals: doc.courseName } }], { limit: 3000, pagination: false })
  const siblings = docs.sort(byChapter)
  const sameKind = siblings.filter((d) => d.contentType === doc.contentType)
  const at = sameKind.findIndex((d) => d.id === doc.id)
  const near = (d: Doc | undefined) => (d ? { kind: 'topic' as const, title: d.title as string, chapterTitle: d.chapterTitle as string, chapterNumber: (d.chapterNumber as number) ?? null, path: webPath(d) } : null)
  return {
    kind: 'topic' as const,
    doc: { ...publicItem(doc), ...noteContent(doc) },
    related: siblings.map(publicItem),
    prev: at > 0 ? near(sameKind[at - 1]) : null,
    next: at >= 0 ? near(sameKind[at + 1]) : null,
  }
}

/** One public note by its number: a course lesson, or a school topic (its book comes with it). */
export async function publicNote(payload: Payload, rawId: string) {
  const id = parsePositiveIntId(rawId)
  const doc = id ? await load(payload, id) : null
  if (!doc || !isPublic(doc)) throw new ServiceError('Study material not found.', 404)
  if (trackOf(doc) === 'course') return courseResponse(payload, doc)
  const place: Place = { board: doc.board, studentClass: doc.studentClass, subject: doc.subject }
  const book = await publicBookData(payload, place)
  const chapters = menu(book)
  const order = readingOrder(chapters)
  const chapter = chapters.find((c) => c.topics.some((t) => t.id === doc.id))
  return {
    kind: 'topic' as const,
    doc: { ...publicItem(doc), ...noteContent(doc) },
    related: book.docs.sort(byChapter).map(publicItem),
    book: bookInfo(book),
    chapter: chapter ? { number: chapter.number, title: chapter.title, path: chapter.path, topics: chapter.topics, practice: chapter.practice } : null,
    ...neighbours(order, order.findIndex((n) => n.id === doc.id)),
  }
}

/* ------------------------------ Signed-in books ------------------------------ */

const inBooks = (p: Place) => (PUBLIC_STUDY_CLASSES as readonly string[]).includes(p.studentClass)

/** Which books this person sees: editors all of them, teachers those of their students' board, class and subject. */
async function visibleBooks(actor: StudyActor) {
  const [chapters, { docs }] = await Promise.all([
    listChapters(actor.payload, new URLSearchParams()),
    findDocs(actor.payload, [...SCHOOL], { limit: 10000, pagination: false, ...NO_BODY }),
  ])
  let places: Awaited<ReturnType<typeof studentPlaces>> = []
  if (actor.isTeacher) places = await studentPlaces(actor)
  const fits = (p: Place) => !actor.isTeacher || places.some((s) => paperFits(p, s))
  const books = new Map<string, { place: Place; chapters: typeof chapters; docs: Doc[] }>()
  const book = (p: Place) => {
    const key = placeKey(p)
    if (!books.has(key)) books.set(key, { place: p, chapters: [], docs: [] })
    return books.get(key)!
  }
  for (const c of chapters) if (inBooks(c) && fits(c)) book(c).chapters.push(c)
  for (const d of docs) {
    const p = { board: String(d.board || ''), studentClass: String(d.studentClass || ''), subject: String(d.subject || '') }
    if (!p.board || !inBooks(p) || !fits(p)) continue
    // Teachers read published topics only.
    if (actor.isTeacher && d.status !== 'published') continue
    book(p).docs.push(d)
  }
  return [...books.values()]
}

export async function listBooks(actor: StudyActor) {
  if (!isEditor(actor) && !actor.isTeacher) throw denied('You do not have access to study books.')
  const covers = await bookExtras(actor.payload)
  const rows = (await visibleBooks(actor)).map((b) => {
    const groups = groupChapters(b.chapters, b.docs)
    const count = (status: string) => b.docs.filter((d) => d.status === status).length
    const published = count('published')
    return {
      key: placeKey(b.place),
      ...b.place,
      title: bookTitle(b.place),
      ...(covers.get(placeKey(b.place)) || NO_EXTRA),
      subjectSlug: slugify(subjectKey(b.place.subject)) || 'subject',
      chapterCount: groups.length,
      topicCount: b.docs.length,
      published,
      draft: count('draft'),
      pending: count('pending_review'),
      rejected: count('rejected'),
      emptyChapters: groups.filter((c) => !c.topics.length).length,
      progress: b.docs.length ? Math.round((published / b.docs.length) * 100) : 0,
      canManage: canManage(actor, { track: 'school', studentClass: b.place.studentClass }),
    }
  })
  rows.sort((a, b) => classRank(a.studentClass) - classRank(b.studentClass) || a.board.localeCompare(b.board) || a.subject.localeCompare(b.subject))
  return { docs: rows, allocatedClasses: actor.allocatedClasses, canCreateAnyClass: actor.isSuperAdmin || (actor.isContentManager && !actor.allocatedClasses) }
}

function placeOf(sp: URLSearchParams | Doc): Place {
  const get = (k: string) => String(sp instanceof URLSearchParams ? sp.get(k) ?? '' : sp[k] ?? '').trim()
  const place = { board: get('board'), studentClass: get('studentClass'), subject: get('subject') }
  if (!(STUDY_BOARDS as readonly string[]).includes(place.board)) throw bad('board', 'Choose the board.')
  if (!(PUBLIC_STUDY_CLASSES as readonly string[]).includes(place.studentClass)) throw bad('studentClass', 'Books exist for Class 1 to Class 10.')
  if (!place.subject) throw bad('subject', 'Subject is required.')
  return place
}

/** One book with every chapter and topic; editors see all statuses, teachers the published topics of their students. */
export async function bookDetail(actor: StudyActor, sp: URLSearchParams) {
  if (!isEditor(actor) && !actor.isTeacher) throw denied('You do not have access to study books.')
  const place = placeOf(sp)
  if (actor.isTeacher) {
    const places = await studentPlaces(actor)
    if (!places.some((s) => paperFits(place, s))) throw new ServiceError('Book not found.', 404)
  }
  const [list, docs, covers] = await Promise.all([listChapters(actor.payload, new URLSearchParams(place)), placeDocs(actor.payload, place, actor.isTeacher ? [{ status: { equals: 'published' } }] : []), bookExtras(actor.payload)])
  const groups = groupChapters(list, docs)
  const base = bookPath(place)
  return {
    book: { ...place, title: bookTitle(place), ...(covers.get(placeKey(place)) || NO_EXTRA), subjectSlug: slugify(subjectKey(place.subject)) || 'subject', path: base, canManage: canManage(actor, { track: 'school', studentClass: place.studentClass }) },
    chapters: groups.map((c) => ({
      id: c.id,
      number: c.number,
      title: c.title,
      path: `${base}/chapter-${c.number}`,
      topics: c.topics.map((d) => ({ ...serializeStudyMaterial(d, actor), path: d.status === 'published' && accessOf(d) === 'public' ? webPath(d) : '' })),
      practice: c.topics.map((d) => ({ topicId: d.id as number, topicTitle: d.title as string, questions: questionsOf(d) })).filter((i) => i.questions.length),
    })),
    totals: {
      chapters: groups.length,
      topics: docs.length,
      published: docs.filter((d) => d.status === 'published').length,
      emptyChapters: groups.filter((c) => !c.topics.length).length,
    },
  }
}

/** Reorders chapters (`chapterIds`) or the topics of one chapter (`chapterId` + `topicIds`). */
export async function reorderBook(actor: StudyActor, body: Doc) {
  if (!isEditor(actor)) throw denied('Only Content Managers and Super Admin can reorder a book.')
  const ids = (raw: unknown, field: string) => {
    const list = Array.isArray(raw) ? raw.map(Number) : []
    if (!list.length || list.some((n) => !Number.isInteger(n) || n <= 0) || new Set(list).size !== list.length) throw bad(field, 'Send each id once.')
    return list
  }
  const update = (collection: string, id: number, data: Doc) => (actor.payload as any).update({ collection, id, data, depth: 0, overrideAccess: true })

  if (body.chapterIds !== undefined) {
    const place = placeOf(body)
    assertManage(actor, { track: 'school', studentClass: place.studentClass })
    const wanted = ids(body.chapterIds, 'chapterIds')
    const list = await listChapters(actor.payload, new URLSearchParams(place))
    if (wanted.length !== list.length || !list.every((c) => wanted.includes(c.id))) throw bad('chapterIds', 'Send every chapter of the book, in the new order.')
    for (const [i, id] of wanted.entries()) await update('syllabus-chapters', id, { position: i + 1 })
    await syncBook(actor.payload, place)
    return { ordered: wanted.length }
  }

  const chapterId = parsePositiveIntId(String(body.chapterId ?? ''))
  if (!chapterId) throw bad('chapterId', 'Choose the chapter.')
  const chapter = await (actor.payload as any).findByID({ collection: 'syllabus-chapters', id: chapterId, depth: 0, disableErrors: true, overrideAccess: true })
  if (!chapter) throw new ServiceError('Chapter not found.', 404)
  assertManage(actor, { track: 'school', studentClass: chapter.studentClass })
  const wanted = ids(body.topicIds, 'topicIds')
  const topics = (await placeDocs(actor.payload, chapter, [{ chapter: { equals: chapterId } }])).map((d) => d.id as number)
  if (wanted.length !== topics.length || !topics.every((id) => wanted.includes(id))) throw bad('topicIds', 'Send every topic of the chapter, in the new order.')
  for (const [i, id] of wanted.entries()) await update('study-materials', id, { topicOrder: i + 1 })
  return { ordered: wanted.length }
}

/** Changes the cover picture and/or the description of a book; only the fields that are sent change, and an empty value clears it. */
export async function setBookInfo(actor: StudyActor, body: Doc) {
  if (!isEditor(actor)) throw denied('Only Content Managers and Super Admin can change a book.')
  const place = placeOf(body)
  assertManage(actor, { track: 'school', studentClass: place.studentClass })
  const data: Doc = {}
  if (body.thumbnail !== undefined) {
    const url = String(body.thumbnail ?? '').trim()
    if (url && (url.length > 600 || !/^(https:\/\/|\/)/.test(url))) throw bad('thumbnail', 'Upload a picture or give a https link.')
    data.thumbnail = url || null
  }
  if (body.description !== undefined) {
    const text = String(body.description ?? '').trim()
    if (text.length > 400) throw bad('description', 'The description can have 400 letters at most.')
    data.description = text || null
  }
  if (!Object.keys(data).length) throw bad('thumbnail', 'Send a thumbnail or a description.')
  const rows = (await bookRows(actor.payload, [{ board: { equals: place.board } }, { studentClass: { equals: place.studentClass } }])).filter((r) => subjectKey(r.subject) === subjectKey(place.subject))
  const [row, ...extra] = rows
  const api = actor.payload as any
  for (const r of extra) await api.delete({ collection: 'study-books', id: r.id, overrideAccess: true })
  if (row) await api.update({ collection: 'study-books', id: row.id, data, depth: 0, overrideAccess: true })
  else if (Object.values(data).some(Boolean)) await api.create({ collection: 'study-books', data: { ...place, ...data }, depth: 0, overrideAccess: true })
  return { thumbnail: data.thumbnail ?? row?.thumbnail ?? null, description: data.description ?? row?.description ?? '' }
}
