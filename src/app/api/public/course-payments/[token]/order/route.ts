import { getPayload } from 'payload'
import config from '@payload-config'
import { apiSuccess, handleRouteError } from '@/lib/api'
import { createPublicCoursePaymentOrder } from '@/services/skillCourseService'

export const dynamic = 'force-dynamic'

type Ctx = { params: Promise<{ token: string }> }

export async function POST(_request: Request, context: Ctx): Promise<Response> {
  try {
    const { token } = await context.params
    const payload = await getPayload({ config })
    return apiSuccess(await createPublicCoursePaymentOrder(payload, token), 'Razorpay order created.')
  } catch (err) {
    return handleRouteError(err, 'Failed to create course payment order.')
  }
}
