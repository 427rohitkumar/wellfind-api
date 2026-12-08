import { getPayload } from 'payload'
import config from '@payload-config'
import { apiSuccess, handleRouteError } from '@/lib/api'
import { getPublicCoursePayment } from '@/services/skillCourseService'

export const dynamic = 'force-dynamic'

type Ctx = { params: Promise<{ token: string }> }

export async function GET(_request: Request, context: Ctx): Promise<Response> {
  try {
    const { token } = await context.params
    const payload = await getPayload({ config })
    return apiSuccess(await getPublicCoursePayment(payload, token), 'Course payment details fetched.')
  } catch (err) {
    return handleRouteError(err, 'Failed to load course payment details.')
  }
}
