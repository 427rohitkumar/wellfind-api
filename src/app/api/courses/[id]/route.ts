import { apiSuccess, handleRouteError, parseJsonObject, requireSuperAdmin } from '@/lib/api'
import { deleteSkillCourse, getSkillCourseDetail, saveSkillCourse } from '@/services/skillCourseService'

export const dynamic = 'force-dynamic'

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireSuperAdmin(request)
  if (!auth.ok) return auth.response
  const { id } = await ctx.params
  try {
    const data = await getSkillCourseDetail(auth.payload, id)
    return apiSuccess(data, 'Course details loaded.')
  } catch (err) {
    return handleRouteError(err, 'Failed to load course details.')
  }
}

export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireSuperAdmin(request)
  if (!auth.ok) return auth.response
  const { id } = await ctx.params
  const body = await parseJsonObject(request)
  if (!body.ok) return body.response
  try {
    const course = await saveSkillCourse(auth.payload, body.data as any, id)
    return apiSuccess({ course }, 'Skill course updated.')
  } catch (err) {
    return handleRouteError(err, 'Failed to update skill course.')
  }
}

export async function DELETE(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireSuperAdmin(request)
  if (!auth.ok) return auth.response
  const { id } = await ctx.params
  try {
    const data = await deleteSkillCourse(auth.payload, id)
    return apiSuccess(data, 'Skill course deleted.')
  } catch (err) {
    return handleRouteError(err, 'Failed to delete skill course.')
  }
}
