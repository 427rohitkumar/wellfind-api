import { getPayload } from 'payload'
import config from '@payload-config'
import { apiSuccess, handleRouteError } from '@/lib/api'
import { getPublicTestPayment } from '@/services/enquiryTestService'

type Ctx = { params: Promise<{ token: string }> }

export async function GET(_request: Request, context: Ctx): Promise<Response> {
  try {
    const { token } = await context.params
    const payload = await getPayload({ config })
    return apiSuccess(await getPublicTestPayment(payload, token), 'Test payment details fetched.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to load test payment details.')
  }
}
