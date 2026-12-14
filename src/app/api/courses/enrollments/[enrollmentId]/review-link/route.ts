import { apiError, apiSuccess, handleRouteError, requireActiveUser } from '@/lib/api'
import { canWrite } from '@/lib/permissions'
import { generateEnrollmentReviewLink } from '@/services/courseReviewService'

export async function POST(
  request: Request,
  { params }: { params: Promise<{ enrollmentId: string }> },
): Promise<Response> {
  try {
    const auth = await requireActiveUser(request)
    if (!auth.ok) return auth.response
    if (!canWrite(auth.user, 'courses')) {
      return apiError('Course write access required.', 403)
    }

    const { enrollmentId } = await params
    const id = Number(enrollmentId)
    if (!Number.isInteger(id) || id <= 0) {
      return apiError('Invalid enrollment ID.', 400)
    }

    return apiSuccess(
      await generateEnrollmentReviewLink(auth.payload, id),
      'Course review link generated.',
    )
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to generate review link.')
  }
}
