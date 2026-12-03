import { getPayload } from 'payload'
import config from '@payload-config'
import { apiError, apiSuccess, handleRouteError, parseJsonObject } from '@/lib/api'
import { verifyPublicOnlineTest } from '@/services/enquiryTestService'

export const dynamic = 'force-dynamic'

type Ctx = { params: Promise<{ token: string }> }

export async function POST(request: Request, context: Ctx): Promise<Response> {
  try {
    const { token } = await context.params
    const body = await parseJsonObject(request)
    if (!body.ok) return body.response
    const phone = body.data.phone ?? body.data.phoneNumber
    const pin = body.data.pin ?? body.data.accessPin
    if (!phone || !pin) {
      return apiError('Registered mobile number and 4-digit access PIN are required.', 400)
    }
    const payload = await getPayload({ config })
    const data = await verifyPublicOnlineTest(payload, token, phone, pin)
    return apiSuccess(data, 'Test verified.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Could not verify online test.')
  }
}
