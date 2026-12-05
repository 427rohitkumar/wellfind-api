import { apiError, apiSuccess, handleRouteError, parseJsonObject } from '@/lib/api'
import { parsePositiveIntId } from '@/lib/studentValidation'
import { requireTeacher } from '@/lib/teacherPortalAuth'
import { ServiceError } from '@/services/studentService'
import { deleteMyPaper, updateMyPaper } from '@/services/teacherPaperService'

/** PATCH /api/teachers/me/papers/:id: change an own paper that no test uses yet. */
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const auth = await requireTeacher(request)
    if (!auth.ok) return auth.response
    const id = parsePositiveIntId((await context.params).id)
    if (!id) return apiError('Question paper not found.', 404)
    const parsed = await parseJsonObject(request)
    if (!parsed.ok) return parsed.response
    return apiSuccess({ doc: await updateMyPaper(auth.payload, auth.user, id, parsed.data) }, 'Question paper saved.')
  } catch (err: unknown) {
    if (err instanceof ServiceError) return apiError(err.message, err.status)
    return handleRouteError(err, 'Failed to save the question paper.')
  }
}

/** DELETE /api/teachers/me/papers/:id */
export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const auth = await requireTeacher(request)
    if (!auth.ok) return auth.response
    const id = parsePositiveIntId((await context.params).id)
    if (!id) return apiError('Question paper not found.', 404)
    return apiSuccess(await deleteMyPaper(auth.payload, auth.user, id), 'Question paper deleted.')
  } catch (err: unknown) {
    if (err instanceof ServiceError) return apiError(err.message, err.status)
    return handleRouteError(err, 'Failed to delete the question paper.')
  }
}
