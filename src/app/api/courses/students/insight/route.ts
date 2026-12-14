import { apiError, apiSuccess, handleRouteError, requireActiveUser } from '@/lib/api'
import { canRead } from '@/lib/permissions'
import { getStudentInsight } from '@/services/studentActivityService'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const auth = await requireActiveUser(request)
  if (!auth.ok) return auth.response
  if (!canRead(auth.user as any, 'courses')) {
    return apiError('You do not have permission to view student insights.', 403)
  }

  try {
    const url = new URL(request.url)
    const enrollmentId = url.searchParams.get('enrollmentId')
    const studentId = url.searchParams.get('studentId')
    const data = await getStudentInsight(auth.payload, { enrollmentId, studentId })
    return apiSuccess(data, 'Student insight loaded.')
  } catch (err) {
    return handleRouteError(err, 'Failed to load student insight.')
  }
}
