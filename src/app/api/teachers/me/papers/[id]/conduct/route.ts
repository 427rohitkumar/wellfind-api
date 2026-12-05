import { apiError, apiSuccess, handleRouteError, parseJsonObject } from '@/lib/api'
import { parsePositiveIntId } from '@/lib/studentValidation'
import { requireTeacher } from '@/lib/teacherPortalAuth'
import { ServiceError } from '@/services/studentService'
import { conductPaper } from '@/services/teacherPaperService'

/** POST /api/teachers/me/papers/:id/conduct { allocationIds, testDate }: record a class test from the paper. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const auth = await requireTeacher(request)
    if (!auth.ok) return auth.response
    const id = parsePositiveIntId((await context.params).id)
    if (!id) return apiError('Question paper not found.', 404)
    const parsed = await parseJsonObject(request)
    if (!parsed.ok) return parsed.response
    return apiSuccess(await conductPaper(auth.payload, auth.user, id, parsed.data), 'Test added for the students.', 201)
  } catch (err: unknown) {
    if (err instanceof ServiceError) return apiError(err.message, err.status)
    return handleRouteError(err, 'Failed to add the test.')
  }
}
