import { getPayload } from 'payload'
import config from '@payload-config'
import { apiSuccess, handleRouteError } from '@/lib/api'
import { createPublicTuitionOrder } from '@/services/tuitionPaymentService'

type Ctx = { params: Promise<{ token: string }> }

export async function POST(_request: Request, context: Ctx): Promise<Response> {
  try {
    const { token } = await context.params
    const payload = await getPayload({ config })
    return apiSuccess(await createPublicTuitionOrder(payload, token), 'Order created.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to create payment order.')
  }
}
