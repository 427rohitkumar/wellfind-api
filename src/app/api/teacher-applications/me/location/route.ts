import { apiSuccess, handleRouteError, parseJsonObject } from '@/lib/api'
import { requireTeacher } from '@/lib/teacherPortalAuth'
import { saveOwnBaseLocation } from '@/services/teacherApplicationService'

/**
 * POST /api/teacher-applications/me/location
 * Captures and locks the logged-in teacher's current base location and service radius.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const auth = await requireTeacher(request)
    if (!auth.ok) return auth.response
    const parsed = await parseJsonObject(request)
    if (!parsed.ok) return parsed.response
    const result = await saveOwnBaseLocation(auth.payload, auth.user, parsed.data)
    return apiSuccess(result, 'Base location saved and locked.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to save base location.')
  }
}
