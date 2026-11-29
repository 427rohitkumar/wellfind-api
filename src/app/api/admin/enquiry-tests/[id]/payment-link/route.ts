import { apiSuccess, authorizeRouteWithId, handleRouteError } from '@/lib/api'
import { createTestPaymentLink } from '@/services/enquiryTestService'

type Ctx = { params: Promise<{ id: string }> }

export async function POST(request: Request, context: Ctx): Promise<Response> {
  try {
    const auth = await authorizeRouteWithId(request, context, { field: 'id', label: 'test' })
    if (!auth.ok) return auth.response
    return apiSuccess(await createTestPaymentLink(auth.payload, auth.entityId, auth.user, request), 'Payment link generated.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to generate payment link.')
  }
}
