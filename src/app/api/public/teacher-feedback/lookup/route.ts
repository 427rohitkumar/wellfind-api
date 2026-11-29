import { getPayload } from 'payload'
import config from '@payload-config'
import { apiSuccess, handleRouteError, parseJsonObject } from '@/lib/api'
import { lookupPublicFeedbackTargets } from '@/services/teacherFeedbackService'

export async function POST(request: Request): Promise<Response> {
  try {
    const body = await parseJsonObject(request)
    if (!body.ok) return body.response
    const payload = await getPayload({ config })
    return apiSuccess(await lookupPublicFeedbackTargets(payload, body.data), 'Student allocation found.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to look up student record.')
  }
}
