import { apiError, apiSuccess, handleRouteError, parseJsonObject, requireSuperAdmin } from '@/lib/api'
import { can } from '@/lib/permissions'
import { parsePositiveIntId } from '@/lib/studentValidation'
import { reviewPaper } from '@/services/questionPaperService'
import { ServiceError } from '@/services/studentService'

/** PUT /api/admin/question-papers/:id/review { action: 'approve' | 'reject', note } */
export async function PUT(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    if (!can(auth.user, 'question_papers', 'write')) return apiError('Only Assessment Manager or Super Admin can approve question papers.', 403)
    const id = parsePositiveIntId((await context.params).id)
    if (!id) return apiError('Question paper not found.', 404)
    const parsed = await parseJsonObject(request)
    if (!parsed.ok) return parsed.response
    return apiSuccess({ doc: await reviewPaper(auth.payload, id, parsed.data, auth.user) }, 'Review saved.')
  } catch (err: unknown) {
    if (err instanceof ServiceError) return apiError(err.message, err.status)
    return handleRouteError(err, 'Failed to save the review.')
  }
}
