import { apiSuccess, authorizeRouteWithId, handleRouteError } from '@/lib/api'
import { deleteScenario } from '@/services/finance/forecastService'

type Ctx = { params: Promise<{ id: string }> }

export async function DELETE(request: Request, context: Ctx): Promise<Response> {
  try {
    const pre = await authorizeRouteWithId(request, context, { field: 'scenarioId', label: 'scenario' })
    if (!pre.ok) return pre.response
    return apiSuccess(await deleteScenario(pre.payload, pre.entityId), 'Scenario deleted.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to delete scenario.')
  }
}
