import { apiSuccess, handleRouteError, parseJsonObject } from '@/lib/api'
import { requireTeacher } from '@/lib/teacherPortalAuth'
import { requestOwnLocationUpdate } from '@/services/teacherApplicationService'

/**
 * POST /api/teacher-applications/me/location/request
 * Submits a teacher request (with reason) to unlock and update their locked base location.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const auth = await requireTeacher(request)
    if (!auth.ok) return auth.response
    const parsed = await parseJsonObject(request)
    if (!parsed.ok) return parsed.response
    const result = await requestOwnLocationUpdate(auth.payload, auth.user, parsed.data)
    return apiSuccess(result, 'Location update request submitted for admin approval.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to submit location update request.')
  }
}
