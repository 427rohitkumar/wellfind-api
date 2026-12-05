import { apiError, apiSuccess, handleRouteError, parseJsonObject } from '@/lib/api'
import { parsePositiveIntId } from '@/lib/studentValidation'
import { requireTeacher } from '@/lib/teacherPortalAuth'
import { ServiceError } from '@/services/studentService'
import { getOnlineRecord, markOnlineRecord } from '@/services/teacherPaperService'

/** GET /api/teachers/me/test-records/:workId: a student's submitted online answers. */
export async function GET(request: Request, context: { params: Promise<{ workId: string }> }): Promise<Response> {
  try {
    const auth = await requireTeacher(request)
    if (!auth.ok) return auth.response
    const id = parsePositiveIntId((await context.params).workId)
    if (!id) return apiError('Test record not found.', 404)
    return apiSuccess(await getOnlineRecord(auth.payload, auth.user, id), 'Test record fetched.')
  } catch (err: unknown) {
    if (err instanceof ServiceError) return apiError(err.message, err.status)
    return handleRouteError(err, 'Failed to fetch the test record.')
  }
}

/** POST /api/teachers/me/test-records/:workId { subjectiveMarks, feedback }: mark the written answers. */
export async function POST(request: Request, context: { params: Promise<{ workId: string }> }): Promise<Response> {
  try {
    const auth = await requireTeacher(request)
    if (!auth.ok) return auth.response
    const id = parsePositiveIntId((await context.params).workId)
    if (!id) return apiError('Test record not found.', 404)
    const parsed = await parseJsonObject(request)
    if (!parsed.ok) return parsed.response
    return apiSuccess(await markOnlineRecord(auth.payload, auth.user, id, parsed.data), 'Marks saved.')
  } catch (err: unknown) {
    if (err instanceof ServiceError) return apiError(err.message, err.status)
    return handleRouteError(err, 'Failed to save the marks.')
  }
}
