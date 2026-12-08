import type { Payload } from 'payload'
import { ACADEMIC_CLASSES } from '@/collections/QuestionPapers'
import { BOARDS, isBoard, subjectKey } from '@/lib/syllabus'
import { extractRelationId } from '@/lib/studentValidation'
import { ServiceError } from '@/services/studentService'

const bad = (field: string, message: string) => new ServiceError(message, 400, [{ field, message }])
const clean = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

type Doc = Record<string, any>

async function find(payload: Payload, where?: Doc): Promise<Doc[]> {
  const res = await (payload as any).find({ collection: 'syllabus-chapters', ...(where ? { where } : {}), sort: ['position', 'id'], limit: 5000, depth: 0, overrideAccess: true })
  return res.docs
}

const view = (c: Doc) => ({ id: c.id as number, board: c.board as string, studentClass: c.studentClass as string, subject: c.subject as string, name: c.name as string, position: (c.position as number) ?? null })

/** Chapters, optionally of one board, class and subject (any spelling of the subject). */
export async function listChapters(payload: Payload, sp: URLSearchParams) {
  const board = sp.get('board')?.trim()
  const studentClass = sp.get('studentClass')?.trim()
  const subject = subjectKey(sp.get('subject'))
  const where: Doc[] = []
  if (board) where.push({ board: { equals: board } })
  if (studentClass) where.push({ studentClass: { equals: studentClass } })
  const docs = await find(payload, where.length ? { and: where } : undefined)
  return docs.filter((c) => !subject || subjectKey(c.subject) === subject).map(view)
}

function placeOf(body: Doc) {
  const board = clean(body.board, 40)
  if (!isBoard(board)) throw bad('board', `Choose the board (${BOARDS.join(', ')}).`)
  const studentClass = clean(body.studentClass, 40)
  if (!(ACADEMIC_CLASSES as readonly string[]).includes(studentClass)) throw bad('studentClass', 'Choose the class (UKG to Class 10).')
  const subject = clean(body.subject, 60)
  if (!subject) throw bad('subject', 'Subject is required.')
  return { board, studentClass, subject }
}

const samePlace = (c: Doc, place: { board: string; studentClass: string; subject: string }) =>
  c.board === place.board && c.studentClass === place.studentClass && subjectKey(c.subject) === subjectKey(place.subject)

/** Adds several chapters at once; names already in the list are skipped. */
export async function addChapters(payload: Payload, body: Doc) {
  const place = placeOf(body)
  const names = (Array.isArray(body.names) ? body.names : []).map((n: unknown) => clean(n, 120)).filter(Boolean)
  if (!names.length) throw bad('names', 'Write at least one chapter name.')
  if (names.length > 60) throw bad('names', 'Add at most 60 chapters at a time.')
  const have = new Set((await find(payload, { and: [{ board: { equals: place.board } }, { studentClass: { equals: place.studentClass } }] })).filter((c) => samePlace(c, place)).map((c) => String(c.name).toLowerCase()))
  const created: Doc[] = []
  for (const name of names) {
    if (have.has(name.toLowerCase())) continue
    have.add(name.toLowerCase())
    created.push(await (payload as any).create({ collection: 'syllabus-chapters', data: { ...place, name }, overrideAccess: true }))
  }
  return { docs: created.map(view), skipped: names.length - created.length }
}

async function load(payload: Payload, id: number) {
  const doc = (await (payload as any).findByID({ collection: 'syllabus-chapters', id, depth: 0, disableErrors: true, overrideAccess: true })) as Doc | null
  if (!doc) throw new ServiceError('Chapter not found.', 404)
  return doc
}

export async function renameChapter(payload: Payload, id: number, body: Doc) {
  const chapter = await load(payload, id)
  const name = clean(body.name, 120)
  if (!name) throw bad('name', 'Chapter name is required.')
  const others = await find(payload, { and: [{ board: { equals: chapter.board } }, { studentClass: { equals: chapter.studentClass } }] })
  if (others.some((c) => c.id !== id && samePlace(c, view(chapter)) && String(c.name).toLowerCase() === name.toLowerCase())) throw new ServiceError('This chapter is already in the list.', 409)
  const saved = view(await (payload as any).update({ collection: 'syllabus-chapters', id, data: { name }, depth: 0, overrideAccess: true }))
  // Study notes show the chapter name, so they follow the new one.
  await (payload as any).update({ collection: 'study-materials', where: { chapter: { equals: id } }, data: { chapterTitle: name }, depth: 0, overrideAccess: true })
  return saved
}

export async function deleteChapter(payload: Payload, id: number) {
  await load(payload, id)
  const used = await (payload as any).count({ collection: 'question-papers', where: { chapters: { in: [id] } }, overrideAccess: true })
  if (used.totalDocs) throw new ServiceError(`${used.totalDocs} question paper(s) use this chapter. Rename it instead.`, 409)
  const notes = await (payload as any).count({ collection: 'study-materials', where: { chapter: { equals: id } }, overrideAccess: true })
  if (notes.totalDocs) throw new ServiceError(`${notes.totalDocs} study note(s) use this chapter. Rename it instead.`, 409)
  await (payload as any).delete({ collection: 'syllabus-chapters', id, overrideAccess: true })
  return { id }
}

export const chapterIdsOf = (doc: Doc): number[] => (Array.isArray(doc.chapters) ? doc.chapters : []).map(extractRelationId).filter((n: unknown): n is number => typeof n === 'number')

/** Chapter names for a set of papers. */
export async function chapterNames(payload: Payload, papers: Doc[]) {
  const ids = [...new Set(papers.flatMap(chapterIdsOf))]
  const docs = ids.length ? await find(payload, { id: { in: ids } }) : []
  const byId = new Map(docs.map((c) => [c.id as number, c.name as string]))
  return (paper: Doc) => chapterIdsOf(paper).filter((id) => byId.has(id)).map((id) => ({ id, name: byId.get(id)! }))
}

/** Half yearly and annual papers cover the whole syllabus, so they need no chapter. */
const WHOLE_SYLLABUS = ['half_yearly', 'annual']

/**
 * Checks the board and chapters of an academic paper. Chosen chapters must belong to its board, class
 * and subject. A finished paper (`complete`) needs a board, and a chapter when a list exists for it.
 */
export async function checkSyllabus(payload: Payload, paper: Doc, complete: boolean) {
  if (paper.testCategory !== 'academic') return
  const ids = chapterIdsOf(paper)
  if (complete && !isBoard(paper.board)) throw bad('board', `Choose the board (${BOARDS.join(', ')}).`)
  if (!isBoard(paper.board)) {
    if (ids.length) throw bad('board', 'Choose the board before choosing chapters.')
    return
  }
  const list = (await find(payload, { and: [{ board: { equals: paper.board } }, { studentClass: { equals: paper.studentClass } }] })).filter((c) => subjectKey(c.subject) === subjectKey(paper.subject))
  if (ids.some((id) => !list.some((c) => c.id === id))) throw bad('chapters', 'A chosen chapter does not belong to this board, class and subject.')
  if (complete && list.length && !ids.length && !WHOLE_SYLLABUS.includes(String(paper.testType))) throw bad('chapters', 'Choose the chapter of this test.')
}

/** Chapter ids sent by a client, or undefined when the request does not change them. */
export function chapterInput(raw: unknown): number[] | undefined {
  if (raw === undefined) return undefined
  if (!Array.isArray(raw) || raw.length > 60) throw bad('chapters', 'Choose the chapters.')
  const ids = [...new Set(raw.map(Number))]
  if (ids.some((n) => !Number.isInteger(n) || n <= 0)) throw bad('chapters', 'Invalid chapter.')
  return ids
}
