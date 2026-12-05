import { apiError, apiSuccess, handleRouteError, parseJsonObject, requireSuperAdmin } from '@/lib/api'
import { can } from '@/lib/permissions'
import { addChapters, listChapters } from '@/services/syllabusService'
import { ServiceError } from '@/services/studentService'

export const dynamic = 'force-dynamic'

/** Chapter list per board, class and subject. */
export async function GET(request: Request): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    if (!can(auth.user, 'question_papers', 'read') && !can(auth.user, 'tests', 'read')) return apiError('Forbidden', 403)
    return apiSuccess({ docs: await listChapters(auth.payload, new URL(request.url).searchParams) }, 'Chapters loaded.')
  } catch (err: unknown) {
    if (err instanceof ServiceError) return apiError(err.message, err.status, err.errors)
    return handleRouteError(err, 'Request failed.')
  }
}

/** Chapter list per board, class and subject. */
export async function POST(request: Request): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    if (!can(auth.user, 'question_papers', 'write')) return apiError('Only Assessment Manager or Super Admin can do this.', 403)
    const parsed = await parseJsonObject(request)
    if (!parsed.ok) return parsed.response
    return apiSuccess(await addChapters(auth.payload, parsed.data), 'Chapters saved.', 201)
  } catch (err: unknown) {
    if (err instanceof ServiceError) return apiError(err.message, err.status, err.errors)
    return handleRouteError(err, 'Request failed.')
  }
}
