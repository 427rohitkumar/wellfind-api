import { apiSuccess, handleRouteError, requireSuperAdmin } from '@/lib/api'
import { generateFinancialReport } from '@/services/finance/analyticsAndReportService'

export async function GET(request: Request): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    const data = await generateFinancialReport(auth.payload, new URL(request.url).searchParams, auth.user)
    return apiSuccess(data, 'Financial report generated.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to generate financial report.')
  }
}
