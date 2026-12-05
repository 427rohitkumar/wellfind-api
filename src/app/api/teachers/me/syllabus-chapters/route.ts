import { apiError, apiSuccess, handleRouteError } from '@/lib/api'
import { requireTeacher } from '@/lib/teacherPortalAuth'
import { ServiceError } from '@/services/studentService'
import { listChapters } from '@/services/syllabusService'

export const dynamic = 'force-dynamic'

/** GET ?board=&studentClass=&subject=: the chapter list to choose from. */
export async function GET(request: Request): Promise<Response> {
  try {
    const auth = await requireTeacher(request)
    if (!auth.ok) return auth.response
    return apiSuccess({ docs: await listChapters(auth.payload, new URL(request.url).searchParams) }, 'Chapters loaded.')
  } catch (err: unknown) {
    if (err instanceof ServiceError) return apiError(err.message, err.status, err.errors)
    return handleRouteError(err, 'Request failed.')
  }
}
