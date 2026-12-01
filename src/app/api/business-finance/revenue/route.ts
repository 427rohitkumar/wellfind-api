import { apiSuccess, handleRouteError, requireSuperAdmin } from '@/lib/api'
import { getRevenueAnalytics } from '@/services/finance/analyticsAndReportService'

export async function GET(request: Request): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    const data = await getRevenueAnalytics(auth.payload, new URL(request.url).searchParams)
    return apiSuccess(data, 'Revenue analytics fetched.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to fetch revenue analytics.')
  }
}
