import { apiError, apiSuccess, handleRouteError } from '@/lib/api'
import { parsePositiveIntId } from '@/lib/studentValidation'
import { requireTeacher } from '@/lib/teacherPortalAuth'
import { ServiceError } from '@/services/studentService'
import { sendToLibrary } from '@/services/teacherPaperService'

export const dynamic = 'force-dynamic'

/** POST: offer the teacher's own paper to the shared library. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const auth = await requireTeacher(request)
    if (!auth.ok) return auth.response
    const id = parsePositiveIntId((await context.params).id)
    if (!id) return apiError('Question paper not found.', 404)
    return apiSuccess({ doc: await sendToLibrary(auth.payload, auth.user, id) }, 'Sent to the Assessment Manager.')
  } catch (err: unknown) {
    if (err instanceof ServiceError) return apiError(err.message, err.status, err.errors)
    return handleRouteError(err, 'Request failed.')
  }
}
