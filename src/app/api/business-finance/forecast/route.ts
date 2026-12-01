import { apiSuccess, handleRouteError, parseJsonObject, requireSuperAdmin } from '@/lib/api'
import { computeProjection, getForecastBaseline, type ForecastAssumptions } from '@/services/finance/forecastService'

export async function GET(request: Request): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    const data = await getForecastBaseline(auth.payload)
    return apiSuccess(data, 'Forecast baseline fetched.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to fetch forecast baseline.')
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    const body = await parseJsonObject(request)
    if (!body.ok) return body.response
    const months = Math.max(1, Math.min(60, Number(body.data.forecastMonths || 1)))
    const assumptions = (body.data.assumptions || body.data) as Partial<ForecastAssumptions>
    const result = computeProjection(assumptions, months)
    return apiSuccess(result, 'Projection calculated.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to compute projection.')
  }
}
