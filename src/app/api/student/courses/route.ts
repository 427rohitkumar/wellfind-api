import { apiSuccess, handleRouteError, requireActiveUser } from '@/lib/api'
import { listStudentCourses } from '@/services/skillCourseService'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const auth = await requireActiveUser(request)
  if (!auth.ok) return auth.response
  try {
    const data = await listStudentCourses(auth.payload, auth.user as any)
    return apiSuccess(data, 'Student courses loaded.')
  } catch (err) {
    return handleRouteError(err, 'Failed to load student courses.')
  }
}
