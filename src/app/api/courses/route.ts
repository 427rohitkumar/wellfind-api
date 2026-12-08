import { apiSuccess, handleRouteError, parseJsonObject, requireSuperAdmin } from '@/lib/api'
import { listSkillCourses, saveSkillCourse } from '@/services/skillCourseService'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const auth = await requireSuperAdmin(request)
  if (!auth.ok) return auth.response
  try {
    const data = await listSkillCourses(auth.payload)
    return apiSuccess(data, 'Skill courses loaded.')
  } catch (err) {
    return handleRouteError(err, 'Failed to load skill courses.')
  }
}

export async function POST(request: Request) {
  const auth = await requireSuperAdmin(request)
  if (!auth.ok) return auth.response
  const body = await parseJsonObject(request)
  if (!body.ok) return body.response
  try {
    const course = await saveSkillCourse(auth.payload, body.data as any)
    return apiSuccess({ course }, 'Skill course created.', 201)
  } catch (err) {
    return handleRouteError(err, 'Failed to create skill course.')
  }
}
