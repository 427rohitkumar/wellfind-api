import { apiError, apiSuccess, handleRouteError, parseJsonObject, requireSuperAdmin } from '@/lib/api'
import { can } from '@/lib/permissions'
import { parsePositiveIntId } from '@/lib/studentValidation'
import { deleteChapter, renameChapter } from '@/services/syllabusService'
import { ServiceError } from '@/services/studentService'

export const dynamic = 'force-dynamic'

/** Rename or delete one chapter. */
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    if (!can(auth.user, 'question_papers', 'write')) return apiError('Only Assessment Manager or Super Admin can do this.', 403)
    const id = parsePositiveIntId((await context.params).id)
    if (!id) return apiError('Not found.', 404)
    const parsed = await parseJsonObject(request)
    if (!parsed.ok) return parsed.response
    return apiSuccess({ doc: await renameChapter(auth.payload, id, parsed.data) }, 'Chapter saved.')
  } catch (err: unknown) {
    if (err instanceof ServiceError) return apiError(err.message, err.status, err.errors)
    return handleRouteError(err, 'Request failed.')
  }
}

/** Rename or delete one chapter. */
export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    if (!can(auth.user, 'question_papers', 'write')) return apiError('Only Assessment Manager or Super Admin can do this.', 403)
    const id = parsePositiveIntId((await context.params).id)
    if (!id) return apiError('Not found.', 404)
    return apiSuccess(await deleteChapter(auth.payload, id), 'Chapter deleted.')
  } catch (err: unknown) {
    if (err instanceof ServiceError) return apiError(err.message, err.status, err.errors)
    return handleRouteError(err, 'Request failed.')
  }
}
