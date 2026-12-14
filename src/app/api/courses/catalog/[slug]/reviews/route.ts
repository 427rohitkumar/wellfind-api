import { getPayload } from 'payload'
import config from '@/payload.config'
import { apiSuccess, handleRouteError } from '@/lib/api'
import { listPublicCourseReviews, submitCourseReviewByCourse } from '@/services/courseReviewService'

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> },
): Promise<Response> {
  try {
    const { slug } = await params
    const payload = await getPayload({ config })
    return apiSuccess(await listPublicCourseReviews(payload, slug), 'Course reviews fetched.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to fetch course reviews.')
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
): Promise<Response> {
  try {
    const { slug } = await params
    const body = await request.json().catch(() => ({}))
    const payload = await getPayload({ config })
    return apiSuccess(await submitCourseReviewByCourse(payload, slug, body), 'Verified review submitted.', 201)
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to submit course review.')
  }
}
