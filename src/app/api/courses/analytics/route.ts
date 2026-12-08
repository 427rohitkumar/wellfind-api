import { apiSuccess, handleRouteError, requireSuperAdmin } from '@/lib/api'
import { getCourseSalesAnalytics } from '@/services/skillCourseService'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const auth = await requireSuperAdmin(request)
  if (!auth.ok) return auth.response
  try {
    const data = await getCourseSalesAnalytics(auth.payload)
    return apiSuccess(data, 'Course sales analytics loaded.')
  } catch (err) {
    return handleRouteError(err, 'Failed to load course sales analytics.')
  }
}
