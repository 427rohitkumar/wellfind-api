import { getPayload } from 'payload'
import config from '@/payload.config'
import { apiSuccess, handleRouteError } from '@/lib/api'
import { lookupStudentForCourseReview } from '@/services/courseReviewService'

export async function POST(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
): Promise<Response> {
  try {
    const { slug } = await params
    const body = (await request.json().catch(() => ({}))) as { identifier?: string }
    const payload = await getPayload({ config })
    return apiSuccess(
      await lookupStudentForCourseReview(payload, slug, body.identifier || ''),
      'Student enrollment verified.',
    )
  } catch (err: unknown) {
    return handleRouteError(err, 'Could not verify student enrollment.')
  }
}
