import { apiSuccess, handleRouteError, requireActiveUser } from '@/lib/api'
import { updateStudentCourseProgress, type StudentProgressInput } from '@/services/skillCourseService'

export const dynamic = 'force-dynamic'

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveUser(request)
  if (!auth.ok) return auth.response

  try {
    const { id } = await context.params
    const body = (await request.json().catch(() => ({}))) as StudentProgressInput
    const data = await updateStudentCourseProgress(auth.payload, auth.user as any, id, body)
    return apiSuccess(data, 'Course progress saved.')
  } catch (err) {
    return handleRouteError(err, 'Failed to save course progress.')
  }
}
