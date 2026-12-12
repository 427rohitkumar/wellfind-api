import { apiError, apiSuccess, handleRouteError, requireActiveUser } from '@/lib/api'
import { canWrite } from '@/lib/permissions'
import { enrollSkillTeacher, type EnrollSkillTeacherInput } from '@/services/skillTeacherService'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const auth = await requireActiveUser(request)
  if (!auth.ok) return auth.response
  if (!canWrite(auth.user as any, 'teachers')) {
    return apiError('Permission denied.', 403)
  }

  try {
    const body = (await request.json().catch(() => ({}))) as EnrollSkillTeacherInput
    const data = await enrollSkillTeacher(auth.payload, body, auth.user as any)
    return apiSuccess(data, 'Skill-based teacher enrolled successfully.')
  } catch (err) {
    return handleRouteError(err, 'Failed to enroll skill-based teacher.')
  }
}
