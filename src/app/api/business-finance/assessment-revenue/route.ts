import { apiError, apiSuccess, handleRouteError, parseJsonObject, requireSuperAdmin } from '@/lib/api'
import { getAssessmentRevenueSummary, updateAssessmentFinanceAction } from '@/services/finance/assessmentFinanceService'

export async function GET(request: Request): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    const data = await getAssessmentRevenueSummary(auth.payload, new URL(request.url).searchParams)
    return apiSuccess(data, 'Assessment revenue fetched.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to fetch assessment revenue.')
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    const body = await parseJsonObject(request)
    if (!body.ok) return body.response
    const testId = Number(body.data.testId)
    if (!Number.isInteger(testId) || testId <= 0) return apiError('Valid testId is required.', 400)
    const data = await updateAssessmentFinanceAction(auth.payload, testId, auth.user, body.data)
    return apiSuccess(data, 'Assessment finance updated.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to update assessment finance.')
  }
}
