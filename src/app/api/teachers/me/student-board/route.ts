import { apiError, apiSuccess, handleRouteError, parseJsonObject } from '@/lib/api'
import { requireTeacher } from '@/lib/teacherPortalAuth'
import { ServiceError } from '@/services/studentService'
import { setStudentBoard } from '@/services/teacherPaperService'

export const dynamic = 'force-dynamic'

/** POST { allocationId, board }: school board of an own student. */
export async function POST(request: Request): Promise<Response> {
  try {
    const auth = await requireTeacher(request)
    if (!auth.ok) return auth.response
    const parsed = await parseJsonObject(request)
    if (!parsed.ok) return parsed.response
    return apiSuccess(await setStudentBoard(auth.payload, auth.user, parsed.data), 'Board saved.')
  } catch (err: unknown) {
    if (err instanceof ServiceError) return apiError(err.message, err.status, err.errors)
    return handleRouteError(err, 'Request failed.')
  }
}
