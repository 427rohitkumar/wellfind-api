import { apiSuccess, authorizeRouteWithId, handleRouteError, parseJsonObject } from '@/lib/api'
import { updateAllocationJoining } from '@/services/teacherAllocationService'

/**
 * PATCH /api/teacher-allocations/:id/joining
 * Admin sets/updates the tuition joining date; Teacher confirms the joining date & starts the monthly cycle.
 */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const pre = await authorizeRouteWithId(request, context, {
      field: 'allocationId',
      label: 'allocation',
      requireAdmin: false,
    })
    if (!pre.ok) return pre.response
    const body = await parseJsonObject(request)
    if (!body.ok) return body.response
    const result = await updateAllocationJoining(pre.payload, pre.entityId, body.data, pre.user)
    return apiSuccess(result, 'Tuition joining date updated successfully.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to update tuition joining date.')
  }
}
