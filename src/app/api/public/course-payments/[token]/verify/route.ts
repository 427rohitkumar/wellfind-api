import { getPayload } from 'payload'
import config from '@payload-config'
import { apiSuccess, handleRouteError, parseJsonObject } from '@/lib/api'
import { verifyPublicCoursePayment } from '@/services/skillCourseService'

export const dynamic = 'force-dynamic'

type Ctx = { params: Promise<{ token: string }> }

export async function POST(request: Request, context: Ctx): Promise<Response> {
  const body = await parseJsonObject(request)
  if (!body.ok) return body.response
  try {
    const { token } = await context.params
    const payload = await getPayload({ config })
    return apiSuccess(await verifyPublicCoursePayment(payload, token, body.data as any), 'Course payment verified.')
  } catch (err) {
    return handleRouteError(err, 'Failed to verify course payment.')
  }
}
