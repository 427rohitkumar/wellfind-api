import { apiError, apiSuccess, handleRouteError, parseJsonObject, requireSuperAdmin } from '@/lib/api'
import {
  generateMonthlyCommissionRecords,
  getTeacherCommissionDashboard,
  recordTuitionCollection,
} from '@/services/finance/commissionEngine'

export async function GET(request: Request): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    const data = await getTeacherCommissionDashboard(auth.payload, new URL(request.url).searchParams)
    return apiSuccess(data, 'Teacher commissions fetched.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to fetch teacher commissions.')
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    const body = await parseJsonObject(request)
    if (!body.ok) return body.response

    const action = String(body.data.action || '')
    if (action === 'generate_month') {
      const month = typeof body.data.month === 'string' ? body.data.month : undefined
      const data = await generateMonthlyCommissionRecords(auth.payload, month, auth.user)
      return apiSuccess(data, 'Monthly commission records generated.')
    }
    if (action === 'record_collection') {
      const recordId = Number(body.data.recordId)
      if (!Number.isInteger(recordId) || recordId <= 0) {
        return apiError('Valid recordId is required.', 400)
      }
      const data = await recordTuitionCollection(auth.payload, recordId, auth.user, body.data)
      return apiSuccess(data, 'Tuition collection recorded.')
    }
    return apiError('Invalid action.', 400)
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to process teacher commission action.')
  }
}
