import { apiSuccess, authorizeRouteWithId, getPublicWebBaseUrl, handleRouteError, parseJsonObject } from '@/lib/api'
import { createTuitionPaymentLink } from '@/services/tuitionPaymentService'

type Ctx = { params: Promise<{ id: string }> }

export async function POST(request: Request, context: Ctx): Promise<Response> {
  try {
    const pre = await authorizeRouteWithId(request, context, { field: 'allocationId', label: 'allocation' })
    if (!pre.ok) return pre.response
    const body = await parseJsonObject(request, { allowEmpty: true })
    if (!body.ok) return body.response
    const result = await createTuitionPaymentLink(
      pre.payload,
      pre.entityId,
      body.data,
      pre.user,
      getPublicWebBaseUrl(request),
    )
    return apiSuccess(result, 'Tuition payment link generated successfully.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to generate tuition payment link.')
  }
}
