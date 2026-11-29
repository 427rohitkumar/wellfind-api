import { getPayload } from 'payload'
import config from '@payload-config'
import { apiSuccess, handleRouteError } from '@/lib/api'
import { getPublicProgressReport } from '@/services/teachingService'

type Ctx = { params: Promise<{ token: string }> }

export async function GET(_request: Request, context: Ctx): Promise<Response> {
  try {
    const { token } = await context.params
    const payload = await getPayload({ config })
    return apiSuccess(await getPublicProgressReport(payload, token), 'Progress report fetched.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to load progress report.')
  }
}
