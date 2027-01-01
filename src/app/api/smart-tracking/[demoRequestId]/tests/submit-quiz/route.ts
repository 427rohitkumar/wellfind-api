import { getPayload } from 'payload'
import config from '@/payload.config'
import { extractMcqQuestions, gradeQuizSubmission, type QuizAnswerInput } from '@/lib/quizGrader'
import {
  computeGradeAndFlag,
  istDateKey,
  verifyDemoRequestAccess,
} from '@/services/smartTrackingService'

export async function POST(
  request: Request,
  context: { params: Promise<{ demoRequestId: string }> },
): Promise<Response> {
  try {
    const { demoRequestId } = await context.params
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    const access = await verifyDemoRequestAccess(payload, demoRequestId, user)
    if (!access.ok) return Response.json({ error: access.error }, { status: access.status })

    const { demoRequest, teacherUserId, parentUserId } = access.data
    const body = (await request.json().catch(() => ({}))) as {
      paperId?: number
      answers?: QuizAnswerInput[]
    }

    const paperId = Number(body.paperId)
    if (!Number.isFinite(paperId) || paperId <= 0) {
      return Response.json({ error: 'Valid paperId is required.' }, { status: 400 })
    }

    const paper = await (payload as any)
      .findByID({ collection: 'question-papers', id: paperId, depth: 1, overrideAccess: true })
      .catch(() => null)
    if (!paper || paper.testCategory !== 'academic' || paper.status !== 'published') {
      return Response.json({ error: 'Quiz paper not found.' }, { status: 404 })
    }

    const questions = extractMcqQuestions(paper.sections)
    if (questions.length === 0) {
      return Response.json({ error: 'This paper has no gradable MCQ questions.' }, { status: 400 })
    }

    const answers = Array.isArray(body.answers) ? body.answers : []
    const graded = gradeQuizSubmission(questions, answers)
    const { percentage, grade, isWeakTopic } = computeGradeAndFlag(graded.score, graded.totalMarks)

    const chDocs = Array.isArray(paper.chapters) ? paper.chapters : []
    const firstCh = chDocs.find((c: any) => typeof c === 'object' && c)
    const chapterTitle = String(firstCh?.name || paper.topic || '').trim().slice(0, 200)

    const testDoc = await (payload as any).create({
      collection: 'tuition-tests',
      data: {
        demoRequest: Number(demoRequest.id),
        teacherUser: teacherUserId,
        parentUser: parentUserId,
        title: String(paper.title || 'In-App MCQ Quiz').slice(0, 160),
        subject: String(paper.subject || 'General').slice(0, 80),
        ...(chapterTitle ? { chapterTitle } : {}),
        testType: 'chapter',
        testDate: istDateKey(),
        marksObtained: graded.score,
        maxMarks: graded.totalMarks,
        percentage,
        grade,
        isWeakTopic,
        teacherRemarks: `Auto-graded in-app quiz (${graded.correctCount}/${questions.length} correct).`,
      },
      overrideAccess: true,
    })

    return Response.json({
      message: `Quiz submitted! Scored ${graded.score}/${graded.totalMarks} (${percentage}%).`,
      result: {
        ...graded,
        percentage,
        grade,
        isWeakTopic,
      },
      test: testDoc,
    }, { status: 201 })
  }
  catch (err: unknown) {
    console.error('[smart-tracking/tests/submit-quiz] POST error:', err)
    return Response.json({ error: 'Could not grade quiz submission.' }, { status: 500 })
  }
}
