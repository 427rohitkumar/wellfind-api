import { getPayload } from 'payload'
import config from '@payload-config'
import { apiError, apiSuccess, handleRouteError, parseJsonObject } from '@/lib/api'
import { submitPublicOnlineTest } from '@/services/enquiryTestService'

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
    const data = await submitPublicOnlineTest(payload, token, phone, pin, body.data.answers)
    return apiSuccess(data, 'Online test submitted.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Could not submit online test.')
  }
}
