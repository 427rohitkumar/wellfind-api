import { apiSuccess, handleRouteError, requireSuperAdmin } from '@/lib/api'
import { parsePositiveIntId } from '@/lib/studentValidation'
import { listAdminTeacherFeedbacks } from '@/services/teacherFeedbackService'

export async function GET(request: Request): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    const sp = new URL(request.url).searchParams
    const teacherId = sp.get('teacherId') ? parsePositiveIntId(sp.get('teacherId')!) : null
    const allocationId = sp.get('allocationId') ? parsePositiveIntId(sp.get('allocationId')!) : null
    return apiSuccess(
      await listAdminTeacherFeedbacks(auth.payload, { teacherId, allocationId }),
      'Teacher feedbacks fetched.',
    )
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to fetch teacher feedbacks.')
  }
}
