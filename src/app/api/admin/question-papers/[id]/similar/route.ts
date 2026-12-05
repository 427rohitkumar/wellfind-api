import { apiError, apiSuccess, handleRouteError, requireSuperAdmin } from '@/lib/api'
import { can } from '@/lib/permissions'
import { parsePositiveIntId } from '@/lib/studentValidation'
import { similarPapers } from '@/services/paperLibraryService'
import { loadPaper } from '@/services/questionPaperService'
import { ServiceError } from '@/services/studentService'

export const dynamic = 'force-dynamic'

/** Library papers that repeat most of this paper. */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    if (!can(auth.user, 'question_papers', 'read') && !can(auth.user, 'tests', 'read')) return apiError('Forbidden', 403)
    const id = parsePositiveIntId((await context.params).id)
    if (!id) return apiError('Not found.', 404)
    return apiSuccess({ docs: await similarPapers(auth.payload, await loadPaper(auth.payload, id)) }, 'Similar papers loaded.')
  } catch (err: unknown) {
    if (err instanceof ServiceError) return apiError(err.message, err.status, err.errors)
    return handleRouteError(err, 'Request failed.')
  }
}
