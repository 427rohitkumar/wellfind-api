import { getPayload } from 'payload'
import config from '@payload-config'
import { apiSuccess, handleRouteError, parseJsonObject } from '@/lib/api'
import { getPublicStudentAddress, submitPublicStudentAddress } from '@/services/studentService'

type Ctx = { params: Promise<{ token: string }> }

export async function GET(_request: Request, context: Ctx): Promise<Response> {
  try {
    const { token } = await context.params
    const payload = await getPayload({ config })
    return apiSuccess(await getPublicStudentAddress(payload, token), 'Address details fetched.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to load address form.')
  }
}

export async function POST(request: Request, context: Ctx): Promise<Response> {
  try {
    const { token } = await context.params
    const body = await parseJsonObject(request)
    if (!body.ok) return body.response
    const payload = await getPayload({ config })
    return apiSuccess(await submitPublicStudentAddress(payload, token, body.data), 'Address saved successfully.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to save address.')
  }
}
