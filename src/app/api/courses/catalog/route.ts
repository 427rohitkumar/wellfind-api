import { apiError, apiSuccess, handleRouteError, requireActiveUser } from '@/lib/api'
import { can, resolveActiveRole, userAssignedRoles } from '@/lib/permissions'
import { listPublishedCourseCatalog } from '@/services/skillCourseService'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const auth = await requireActiveUser(request)
  if (!auth.ok) return auth.response
  const activeRole = resolveActiveRole(auth.user, request)
  const allowed = can(auth.user, 'courses', 'read', activeRole) || userAssignedRoles(auth.user).includes('teacher')
  if (!allowed) return apiError('You do not have access to this area.', 403)
  try {
    const data = await listPublishedCourseCatalog(auth.payload)
    return apiSuccess(data, 'Published course catalog loaded.')
  } catch (err) {
    return handleRouteError(err, 'Failed to load course catalog.')
  }
}
