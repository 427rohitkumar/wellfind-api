import { apiSuccess, handleRouteError, parseJsonObject, requireSuperAdmin } from '@/lib/api'
import { getFinancialSettings, updateFinancialSettings } from '@/services/finance/settingsService'

export async function GET(request: Request): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    return apiSuccess(await getFinancialSettings(auth.payload), 'Financial settings fetched.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to fetch financial settings.')
  }
}

export async function PATCH(request: Request): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    const body = await parseJsonObject(request)
    if (!body.ok) return body.response
    return apiSuccess(await updateFinancialSettings(auth.payload, auth.user, body.data), 'Financial settings updated.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to update financial settings.')
  }
}
