import { apiError, apiSuccess, handleRouteError, requireActiveUser } from '@/lib/api'
import { canWrite } from '@/lib/permissions'
import { assignTeacherToSkillCourses } from '@/services/skillTeacherService'

export const dynamic = 'force-dynamic'

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveUser(request)
  if (!auth.ok) return auth.response
  if (!canWrite(auth.user as any, 'teachers')) {
    return apiError('Permission denied.', 403)
  }

  try {
    const { id } = await context.params
    const body = (await request.json().catch(() => ({}))) as { courseIds?: Array<number | string> }
    const data = await assignTeacherToSkillCourses(auth.payload, id, body.courseIds || [])
    return apiSuccess(data, 'Assigned skill courses updated.')
  } catch (err) {
    return handleRouteError(err, 'Failed to assign skill courses.')
  }
}
