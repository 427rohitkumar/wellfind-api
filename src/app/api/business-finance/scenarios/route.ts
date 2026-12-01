import { apiSuccess, handleRouteError, parseJsonObject, requireSuperAdmin } from '@/lib/api'
import { listScenarios, saveScenario } from '@/services/finance/forecastService'

export async function GET(request: Request): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    return apiSuccess(await listScenarios(auth.payload), 'Scenarios fetched.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to fetch scenarios.')
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    const body = await parseJsonObject(request)
    if (!body.ok) return body.response
    const created = await saveScenario(auth.payload, auth.user, body.data)
    return apiSuccess(created, 'Scenario saved.', 201)
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to save scenario.')
  }
}
