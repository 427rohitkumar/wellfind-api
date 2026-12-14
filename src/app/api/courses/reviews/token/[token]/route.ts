import { getPayload } from 'payload'
import config from '@/payload.config'
import { apiSuccess, handleRouteError } from '@/lib/api'
import { getReviewPageByToken, submitReviewByToken } from '@/services/courseReviewService'

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
): Promise<Response> {
  try {
    const { token } = await params
    const payload = await getPayload({ config })
    return apiSuccess(await getReviewPageByToken(payload, token), 'Review invitation loaded.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to load review invitation.')
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
): Promise<Response> {
  try {
    const { token } = await params
    const body = await request.json().catch(() => ({}))
    const payload = await getPayload({ config })
    return apiSuccess(await submitReviewByToken(payload, token, body), 'Thank you! Your verified review has been saved.', 201)
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to submit review.')
  }
}
