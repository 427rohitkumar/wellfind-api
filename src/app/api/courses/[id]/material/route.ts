import { apiSuccess, handleRouteError, requireSuperAdmin } from '@/lib/api'
import { getSkillCourseMaterial } from '@/services/skillCourseService'

export const dynamic = 'force-dynamic'

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireSuperAdmin(request)
  if (!auth.ok) return auth.response
  const { id } = await ctx.params
  try {
    const data = await getSkillCourseMaterial(auth.payload, id)
    return apiSuccess(data, 'Course material loaded.')
  } catch (err) {
    return handleRouteError(err, 'Failed to load course material.')
  }
}
