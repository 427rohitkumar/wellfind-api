import { apiError, apiSuccess, handleRouteError, requireActiveUser } from '@/lib/api'
import { getMyAssignedSkillCourses } from '@/services/skillTeacherService'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const auth = await requireActiveUser(request)
  if (!auth.ok) return auth.response
  if (auth.user.role !== 'teacher') {
    return apiError('Teacher access required.', 403)
  }

  try {
    const data = await getMyAssignedSkillCourses(auth.payload, auth.user.id)
    return apiSuccess(data, 'Assigned skill courses loaded.')
  } catch (err) {
    return handleRouteError(err, 'Failed to load assigned skill courses.')
  }
}
