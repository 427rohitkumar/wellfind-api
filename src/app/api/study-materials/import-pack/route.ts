import { ServiceError } from '@/services/studentService'
import { studyHandler } from '@/lib/studyRoute'
import { isEditor } from '@/services/studyMaterialService'

export const dynamic = 'force-dynamic'

function k(...parts: unknown[]): string {
  return parts.map(p => String(p ?? '').trim().toLowerCase()).join('|')
}

function slugify(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'note'
}

const VALID_BOARDS = new Set(['CBSE', 'ICSE', 'Bihar Board', 'Wellfind Kids'])
const VALID_CLASSES = new Set([
  'Nursery', 'LKG', 'UKG',
  'Class 1', 'Class 2', 'Class 3', 'Class 4', 'Class 5',
  'Class 6', 'Class 7', 'Class 8', 'Class 9', 'Class 10',
])
const VALID_TYPES = new Set([
  'Chapter Notes', 'Worksheet', 'Formula Sheet', 'Revision Guide', 'Activity Pack', 'Video Lesson',
])
const VALID_TEST_TYPES = new Set(['weekly', 'monthly', 'unit', 'term', 'half_yearly', 'annual', 'practice', 'other'])

export const POST = studyHandler(
  { body: true, message: 'Content pack imported.' },
  async ({ actor, body }) => {
    if (!isEditor(actor)) {
      throw new ServiceError('Only Super Admin and Content Managers can import content packs.', 403)
    }

    const payload = actor.payload as any
    const overwrite = Boolean(body.overwrite)
    const books = Array.isArray(body.books) ? body.books : []
    const chapters = Array.isArray(body.chapters) ? body.chapters : []
    const materials = Array.isArray(body.materials) ? body.materials : []
    const questionPapers = Array.isArray(body.questionPapers) ? body.questionPapers : []

    if (books.length === 0 && chapters.length === 0 && materials.length === 0 && questionPapers.length === 0) {
      throw new ServiceError('Content pack is empty. Provide books, chapters, materials, or questionPapers.', 400)
    }

    const summary = {
      booksCreated: 0,
      booksSkipped: 0,
      chaptersCreated: 0,
      chaptersSkipped: 0,
      materialsCreated: 0,
      materialsUpdated: 0,
      materialsSkipped: 0,
      papersCreated: 0,
      papersSkipped: 0,
    }

    // Load existing school-track records once for idempotent natural-key matching.
    const [existingBooksRes, existingChaptersRes, existingMaterialsRes, existingPapersRes] = await Promise.all([
      payload.find({ collection: 'study-books', limit: 2000, depth: 0, overrideAccess: true }),
      payload.find({ collection: 'syllabus-chapters', limit: 5000, depth: 0, overrideAccess: true }),
      payload.find({
        collection: 'study-materials',
        where: { track: { equals: 'school' } },
        limit: 5000,
        depth: 0,
        overrideAccess: true,
      }),
      payload.find({ collection: 'question-papers', limit: 2000, depth: 0, overrideAccess: true }),
    ])

    const bookSet = new Set<string>(
      (existingBooksRes.docs ?? []).map((b: any) => k(b.board, b.studentClass, b.subject)),
    )
    const chapterMap = new Map<string, number>()
    for (const ch of existingChaptersRes.docs ?? []) {
      chapterMap.set(k(ch.board, ch.studentClass, ch.subject, ch.name), Number(ch.id))
    }
    const materialMap = new Map<string, number>()
    for (const m of existingMaterialsRes.docs ?? []) {
      materialMap.set(k(m.board, m.studentClass, m.subject, m.title), Number(m.id))
    }
    const paperSet = new Set<string>(
      (existingPapersRes.docs ?? []).map((p: any) => String(p.code ?? '').trim().toLowerCase()),
    )

    // 1. study-books
    for (const raw of books as any[]) {
      const board = String(raw?.board ?? '').trim()
      const studentClass = String(raw?.studentClass ?? '').trim()
      const subject = String(raw?.subject ?? '').trim()
      if (!board || !studentClass || !subject) {
        summary.booksSkipped += 1
        continue
      }
      const key = k(board, studentClass, subject)
      if (bookSet.has(key)) {
        summary.booksSkipped += 1
        continue
      }
      await payload.create({
        collection: 'study-books',
        data: {
          board: board.slice(0, 40),
          studentClass: studentClass.slice(0, 40),
          subject: subject.slice(0, 60),
          ...(raw?.description ? { description: String(raw.description).slice(0, 400) } : {}),
          ...(raw?.thumbnail ? { thumbnail: String(raw.thumbnail).slice(0, 600) } : {}),
        },
        overrideAccess: true,
      })
      bookSet.add(key)
      summary.booksCreated += 1
    }

    // 2. syllabus-chapters
    for (const raw of chapters as any[]) {
      const board = String(raw?.board ?? '').trim()
      const studentClass = String(raw?.studentClass ?? '').trim()
      const subject = String(raw?.subject ?? '').trim()
      const name = String(raw?.name ?? '').trim()
      if (!board || !studentClass || !subject || !name) {
        summary.chaptersSkipped += 1
        continue
      }
      const key = k(board, studentClass, subject, name)
      if (chapterMap.has(key)) {
        summary.chaptersSkipped += 1
        continue
      }
      const created = await payload.create({
        collection: 'syllabus-chapters',
        data: {
          board: board.slice(0, 40),
          studentClass: studentClass.slice(0, 40),
          subject: subject.slice(0, 60),
          name: name.slice(0, 120),
          ...(Number(raw?.position) > 0 ? { position: Math.round(Number(raw.position)) } : {}),
        },
        overrideAccess: true,
      })
      chapterMap.set(key, Number(created.id))
      summary.chaptersCreated += 1
    }

    // 3. study-materials (school track ONLY)
    for (const raw of materials as any[]) {
      const board = String(raw?.board ?? '').trim()
      const studentClass = String(raw?.studentClass ?? '').trim()
      const subject = String(raw?.subject ?? '').trim()
      const chapterName = String(raw?.chapterName ?? '').trim()
      const title = String(raw?.title ?? '').trim()
      if (!VALID_BOARDS.has(board) || !VALID_CLASSES.has(studentClass) || !subject || !title) {
        summary.materialsSkipped += 1
        continue
      }
      const key = k(board, studentClass, subject, title)
      const existingMatId = materialMap.get(key)
      if (existingMatId) {
        if (overwrite) {
          await payload.update({
            collection: 'study-materials',
            id: existingMatId,
            data: {
              ...(raw?.summary ? { summary: String(raw.summary).slice(0, 2000) } : {}),
              ...(raw?.intro ? { intro: String(raw.intro).slice(0, 2000) } : {}),
              ...(Array.isArray(raw?.keyPoints) ? { keyPoints: raw.keyPoints.map(String) } : {}),
              ...(Array.isArray(raw?.learnPoints) ? { learnPoints: raw.learnPoints.map(String) } : {}),
              ...(raw?.body ? { body: String(raw.body).slice(0, 200000) } : {}),
              ...(Number(raw?.readingMinutes) > 0 ? { readingMinutes: Math.round(Number(raw.readingMinutes)) } : {}),
              ...(raw?.access === 'private' || raw?.access === 'public' ? { access: raw.access } : {}),
            },
            overrideAccess: true,
          })
          summary.materialsUpdated += 1
        } else {
          summary.materialsSkipped += 1
        }
        continue
      }
      const chapterId = chapterName ? chapterMap.get(k(board, studentClass, subject, chapterName)) : undefined
      const access = raw?.access === 'private' ? 'private' : 'public'
      const status = raw?.status === 'published' || raw?.status === 'pending_review' || raw?.status === 'rejected'
        ? raw.status
        : 'draft'
      const contentType = VALID_TYPES.has(String(raw?.contentType ?? '')) ? String(raw.contentType) : 'Chapter Notes'
      const urlSlug = slugify(title)

      const createdMat = await payload.create({
        collection: 'study-materials',
        data: {
          track: 'school',
          board,
          studentClass,
          subject: subject.slice(0, 100),
          ...(chapterId ? { chapter: chapterId } : {}),
          chapterTitle: (chapterName || title).slice(0, 200),
          title: title.slice(0, 240),
          contentType,
          access,
          status,
          urlSlug,
          ...(Number(raw?.readingMinutes) > 0 ? { readingMinutes: Math.round(Number(raw.readingMinutes)) } : {}),
          ...(raw?.summary ? { summary: String(raw.summary).slice(0, 2000) } : {}),
          ...(raw?.intro ? { intro: String(raw.intro).slice(0, 2000) } : {}),
          ...(Array.isArray(raw?.keyPoints) ? { keyPoints: raw.keyPoints.map(String) } : {}),
          ...(Array.isArray(raw?.learnPoints) ? { learnPoints: raw.learnPoints.map(String) } : {}),
          ...(raw?.body ? { body: String(raw.body).slice(0, 200000) } : {}),
          createdBy: actor.userId,
          createdByName: String(actor.user?.fullName || actor.user?.name || 'Content Manager').slice(0, 120),
          createdByRole: actor.activeRole,
        },
        overrideAccess: true,
      })
      materialMap.set(key, Number(createdMat.id))
      summary.materialsCreated += 1
    }

    // 4. question-papers (academic ONLY)
    for (const raw of questionPapers as any[]) {
      const code = String(raw?.code ?? '').trim()
      const board = String(raw?.board ?? '').trim()
      const studentClass = String(raw?.studentClass ?? '').trim()
      const subject = String(raw?.subject ?? '').trim()
      const title = String(raw?.title ?? '').trim()
      const chapterName = String(raw?.chapterName ?? '').trim()
      const sections = Array.isArray(raw?.sections) ? raw.sections : null
      if (!code || !board || !studentClass || !subject || !title || !sections || sections.length === 0) {
        summary.papersSkipped += 1
        continue
      }
      const codeKey = code.toLowerCase()
      if (paperSet.has(codeKey)) {
        summary.papersSkipped += 1
        continue
      }
      const chapterId = chapterName ? chapterMap.get(k(board, studentClass, subject, chapterName)) : undefined
      const testType = VALID_TEST_TYPES.has(String(raw?.testType ?? '')) ? String(raw.testType) : 'practice'

      await payload.create({
        collection: 'question-papers',
        data: {
          code: code.slice(0, 40),
          title: title.slice(0, 160),
          testCategory: 'academic',
          testType,
          board: board.slice(0, 40),
          studentClass: studentClass.slice(0, 40),
          subject: subject.slice(0, 60),
          ...(chapterId ? { chapters: [chapterId] } : {}),
          mode: 'both',
          status: 'published',
          durationMinutes: Number(raw?.durationMinutes) >= 5 ? Number(raw.durationMinutes) : 30,
          totalMarks: Number(raw?.totalMarks) >= 1 ? Number(raw.totalMarks) : 10,
          sections,
          createdBy: actor.userId,
        },
        overrideAccess: true,
      })
      paperSet.add(codeKey)
      summary.papersCreated += 1
    }

    return summary
  },
)
