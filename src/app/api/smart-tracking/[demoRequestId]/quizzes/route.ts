import { getPayload } from 'payload'
import config from '@/payload.config'
import { extractMcqQuestions, sanitizeQuizQuestions } from '@/lib/quizGrader'
import { verifyDemoRequestAccess } from '@/services/smartTrackingService'

export async function GET(
  request: Request,
  context: { params: Promise<{ demoRequestId: string }> },
): Promise<Response> {
  try {
    const { demoRequestId } = await context.params
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    const access = await verifyDemoRequestAccess(payload, demoRequestId, user)
    if (!access.ok) return Response.json({ error: access.error }, { status: access.status })

    const { requirement } = access.data
    const url = new URL(request.url)
    const subjectFilter = String(url.searchParams.get('subject') || '').trim().toLowerCase()
    const chapterTitleFilter = String(url.searchParams.get('chapterTitle') || '').trim().toLowerCase()
    const chapterIdRaw = url.searchParams.get('chapterId')
    const chapterIdFilter = chapterIdRaw && /^\d+$/.test(chapterIdRaw) ? Number(chapterIdRaw) : null

    const board = String(requirement?.board || '').trim().toLowerCase()
    const studentClass = String(requirement?.studentClass || '').trim().toLowerCase()

    const papersRes = await (payload as any).find({
      collection: 'question-papers',
      where: {
        and: [
          { testCategory: { equals: 'academic' } },
          { status: { equals: 'published' } },
        ],
      },
      limit: 200,
      depth: 1,
      overrideAccess: true,
    })

    const quizzes = []
    for (const p of papersRes.docs ?? []) {
      const pBoard = String(p.board || '').trim().toLowerCase()
      const pClass = String(p.studentClass || '').trim().toLowerCase()
      const pSubject = String(p.subject || '').trim().toLowerCase()
      if (board && pBoard && pBoard !== board) continue
      if (studentClass && pClass && pClass !== studentClass) continue
      if (subjectFilter && pSubject !== subjectFilter) continue

      const chDocs = Array.isArray(p.chapters) ? p.chapters : []
      const firstCh = chDocs.find((c: any) => typeof c === 'object' && c)
      const chapterTitle = String(firstCh?.name || p.topic || '').trim()

      if (chapterIdFilter) {
        const hasId = chDocs.some((c: any) => Number(typeof c === 'object' ? c?.id : c) === chapterIdFilter)
        if (!hasId) continue
      } else if (chapterTitleFilter) {
        if (!chapterTitle.toLowerCase().includes(chapterTitleFilter)) continue
      }

      const rawMcqs = extractMcqQuestions(p.sections)
      if (rawMcqs.length === 0) continue

      const safeQuestions = sanitizeQuizQuestions(rawMcqs)
      const computedMarks = safeQuestions.reduce((s, q) => s + q.marks, 0)

      quizzes.push({
        id: Number(p.id),
        code: String(p.code || ''),
        title: String(p.title || 'Practice Quiz'),
        subject: String(p.subject || 'General'),
        chapterTitle,
        questionCount: safeQuestions.length,
        totalMarks: computedMarks,
        durationMinutes: Number(p.durationMinutes) || 20,
        questions: safeQuestions,
      })
    }

    return Response.json({ quizzes })
  }
  catch (err: unknown) {
    console.error('[smart-tracking/quizzes] GET error:', err)
    return Response.json({ error: 'Could not load quizzes.' }, { status: 500 })
  }
}
