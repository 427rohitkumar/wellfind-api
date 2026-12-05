import { apiError, apiSuccess, handleRouteError, parseJsonObject, requireSuperAdmin } from '@/lib/api'
import { can } from '@/lib/permissions'
import { parsePositiveIntId } from '@/lib/studentValidation'
import { setPaperTeachers } from '@/services/questionPaperService'
import { ServiceError } from '@/services/studentService'

/** PUT /api/admin/question-papers/:id/teachers { teacherIds }: who can use this paper. */
export async function PUT(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    if (!can(auth.user, 'question_papers', 'write')) return apiError('Only Assessment Manager or Super Admin can assign papers.', 403)
    const id = parsePositiveIntId((await context.params).id)
    if (!id) return apiError('Question paper not found.', 404)
    const parsed = await parseJsonObject(request)
    if (!parsed.ok) return parsed.response
    return apiSuccess({ doc: await setPaperTeachers(auth.payload, id, parsed.data) }, 'Teachers saved.')
  } catch (err) {
    if (err instanceof ServiceError) return apiError(err.message, err.status)
    return handleRouteError(err, 'Failed to assign the paper.')
  }
}
