import { apiSuccess, authorizeRouteWithId, handleRouteError, parseJsonObject } from '@/lib/api'
import { recordManualTuitionPayment } from '@/services/tuitionPaymentService'

type Ctx = { params: Promise<{ id: string }> }

export async function POST(request: Request, context: Ctx): Promise<Response> {
  try {
    const pre = await authorizeRouteWithId(request, context, { field: 'allocationId', label: 'allocation' })
    if (!pre.ok) return pre.response
    const body = await parseJsonObject(request)
    if (!body.ok) return body.response
    const result = await recordManualTuitionPayment(pre.payload, pre.entityId, body.data, pre.user)
    return apiSuccess(result, 'Tuition payment recorded successfully.', 201)
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to record tuition payment.')
  }
}
