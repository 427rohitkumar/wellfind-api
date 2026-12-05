import { apiError, apiSuccess, handleRouteError, requireSuperAdmin } from '@/lib/api'
import { can } from '@/lib/permissions'
import { listPaperTeachers } from '@/services/questionPaperService'

export const dynamic = 'force-dynamic'

/** GET /api/admin/question-papers/teachers: active teacher accounts a paper can be given to. */
export async function GET(request: Request): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    if (!can(auth.user, 'question_papers', 'read')) return apiError('Forbidden', 403)
    return apiSuccess({ docs: await listPaperTeachers(auth.payload) }, 'Teachers loaded.')
  } catch (err) {
    return handleRouteError(err, 'Failed to load teachers.')
  }
}
