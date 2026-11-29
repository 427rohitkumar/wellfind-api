import { getPayload } from 'payload'
import config from '@payload-config'
import { apiSuccess, handleRouteError, parseJsonObject } from '@/lib/api'
import { submitPublicFeedback } from '@/services/teacherFeedbackService'

export async function POST(request: Request): Promise<Response> {
  try {
    const body = await parseJsonObject(request)
    if (!body.ok) return body.response
    const payload = await getPayload({ config })
    return apiSuccess(await submitPublicFeedback(payload, body.data), 'Thank you! Your feedback has been submitted.', 201)
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to submit feedback.')
  }
}
