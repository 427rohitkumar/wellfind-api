import { getPayload } from 'payload'
import config from '@payload-config'
import { apiSuccess, handleRouteError, parseJsonObject } from '@/lib/api'
import { verifyPublicTestPayment } from '@/services/enquiryTestService'

type Ctx = { params: Promise<{ token: string }> }

export async function POST(request: Request, context: Ctx): Promise<Response> {
  try {
    const { token } = await context.params
    const body = await parseJsonObject(request)
    if (!body.ok) return body.response
    const payload = await getPayload({ config })
    return apiSuccess(await verifyPublicTestPayment(payload, token, body.data), 'Payment verified.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to verify payment.')
  }
}
