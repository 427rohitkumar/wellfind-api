import { apiError, apiSuccess, handleRouteError, parseJsonObject, requireSuperAdmin } from '@/lib/api'
import { parsePositiveIntId } from '@/lib/studentValidation'
import { reviewLocationUpdateRequest } from '@/services/teacherApplicationService'

/**
 * POST /api/teacher-enquiries/[id]/location-request
 * Approves or rejects a teacher's pending location update request.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response

    const { id: rawId } = await context.params
    const enquiryId = parsePositiveIntId(rawId)
    if (!enquiryId) {
      return apiError('Invalid teacher enquiry ID.', 400)
    }

    const parsed = await parseJsonObject(request)
    if (!parsed.ok) return parsed.response

    const updated = await reviewLocationUpdateRequest(
      auth.payload,
      enquiryId,
      auth.user,
      parsed.data,
    )
    return apiSuccess(updated, 'Location update request reviewed.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to review location update request.')
  }
}
