import { apiSuccess, handleRouteError, requireSuperAdmin } from '@/lib/api'
import { listStudyCollectionsForCourse } from '@/services/skillCourseService'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const auth = await requireSuperAdmin(request)
  if (!auth.ok) return auth.response
  try {
    const data = await listStudyCollectionsForCourse(auth.payload)
    return apiSuccess(data, 'Content Manager course collections loaded.')
  } catch (err) {
    return handleRouteError(err, 'Failed to load content collections.')
  }
}
