/**
 * The shared library of academic papers. Papers written by Wellfind staff are in it once published;
 * a teacher paper enters only when the Assessment Manager accepts it. Teachers see the library papers
 * that match their students, with no manual assigning.
 */
import type { Payload } from 'payload'
import { overlap, questionFingerprints } from '@/lib/syllabus'
import { extractRelationId } from '@/lib/studentValidation'
import { ServiceError } from '@/services/studentService'

type Doc = Record<string, any>

export const libraryStatuses = ['none', 'requested', 'shared', 'declined'] as const
export type LibraryStatus = (typeof libraryStatuses)[number]

export const libraryStatusOf = (p: Doc): LibraryStatus => ((libraryStatuses as readonly string[]).includes(p.libraryStatus) ? p.libraryStatus : 'none')

export const inLibrary = (p: Doc) => p.testCategory === 'academic' && p.status === 'published' && (!extractRelationId(p.ownerTeacher) || libraryStatusOf(p) === 'shared')

/** Every library paper, optionally of some classes only. */
export async function libraryPapers(payload: Payload, classes?: string[]): Promise<Doc[]> {
  if (classes && !classes.length) return []
  const res = await (payload as any).find({
    collection: 'question-papers',
    where: { and: [{ testCategory: { equals: 'academic' } }, { status: { equals: 'published' } }, ...(classes ? [{ studentClass: { in: classes } }] : [])] },
    sort: '-createdAt',
    limit: 3000,
    depth: 0,
    overrideAccess: true,
  })
  return (res.docs as Doc[]).filter(inLibrary)
}

/** Library papers that share at least `min` percent of this paper's questions, closest first. */
export async function similarPapers(payload: Payload, paper: Doc, min = 60) {
  const own = questionFingerprints(paper.sections)
  if (!own.size) return []
  return (await libraryPapers(payload, [paper.studentClass]))
    .filter((p) => p.id !== paper.id)
    .map((p) => ({ id: p.id as number, code: p.code as string, title: p.title as string, ...overlap(own, questionFingerprints(p.sections)) }))
    .filter((p) => p.percent >= min)
    .sort((a, b) => Number(b.exact) - Number(a.exact) || b.percent - a.percent)
}

/** The same question set cannot be in the library twice. */
export async function assertNotInLibrary(payload: Payload, paper: Doc) {
  const twin = (await similarPapers(payload, paper, 100)).find((p) => p.exact)
  if (twin) throw new ServiceError(`The library already has a paper with the same questions: ${twin.code} · ${twin.title}.`, 409, [{ field: 'sections', message: 'These questions are already in the library.' }])
}
