import { apiSuccess, handleRouteError, parseJsonObject, requireSuperAdmin } from '@/lib/api'
import { enrollStudentManually } from '@/services/skillCourseService'

export const dynamic = 'force-dynamic'

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireSuperAdmin(request)
  if (!auth.ok) return auth.response
  const { id } = await ctx.params
  const body = await parseJsonObject(request)
  if (!body.ok) return body.response
  try {
    const enrollment = await enrollStudentManually(auth.payload, id, body.data as any)
    return apiSuccess({ enrollment }, 'Student enrolled in course.', 201)
  } catch (err) {
    return handleRouteError(err, 'Failed to enroll student.')
  }
}
