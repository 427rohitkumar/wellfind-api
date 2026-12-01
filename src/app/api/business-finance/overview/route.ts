import { apiSuccess, handleRouteError, requireSuperAdmin } from '@/lib/api'
import { getOverviewDashboard } from '@/services/finance/analyticsAndReportService'

export async function GET(request: Request): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    const data = await getOverviewDashboard(auth.payload, new URL(request.url).searchParams)
    return apiSuccess(data, 'Business finance overview fetched.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to fetch business finance overview.')
  }
}
