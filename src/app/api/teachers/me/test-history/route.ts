import { apiError, apiSuccess, handleRouteError } from '@/lib/api'
import { requireTeacher } from '@/lib/teacherPortalAuth'
import { ServiceError } from '@/services/studentService'
import { testHistory } from '@/services/teacherPaperService'

export const dynamic = 'force-dynamic'

/** GET /api/teachers/me/test-history?allocationId=&subject=: class test records of own students. */
export async function GET(request: Request): Promise<Response> {
  try {
    const auth = await requireTeacher(request)
    if (!auth.ok) return auth.response
    return apiSuccess(await testHistory(auth.payload, auth.user, new URL(request.url).searchParams), 'Test history fetched.')
  } catch (err: unknown) {
    if (err instanceof ServiceError) return apiError(err.message, err.status)
    return handleRouteError(err, 'Failed to fetch the test history.')
  }
}
