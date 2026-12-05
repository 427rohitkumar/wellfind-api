import { apiError, apiSuccess, getPublicWebBaseUrl, handleRouteError, parseJsonObject } from '@/lib/api'
import { requireTeacher } from '@/lib/teacherPortalAuth'
import { ServiceError } from '@/services/studentService'
import { createMyPaper, listMyPapers } from '@/services/teacherPaperService'

export const dynamic = 'force-dynamic'

/** GET /api/teachers/me/papers: the signed-in teacher's own papers and the ones given to them. */
export async function GET(request: Request): Promise<Response> {
  try {
    const auth = await requireTeacher(request)
    if (!auth.ok) return auth.response
    return apiSuccess(await listMyPapers(auth.payload, auth.user, getPublicWebBaseUrl(request)), 'Question papers fetched.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to fetch your question papers.')
  }
}

/** POST /api/teachers/me/papers: a new paper by the teacher (`submit: true` to finish it). */
export async function POST(request: Request): Promise<Response> {
  try {
    const auth = await requireTeacher(request)
    if (!auth.ok) return auth.response
    const parsed = await parseJsonObject(request)
    if (!parsed.ok) return parsed.response
    return apiSuccess({ doc: await createMyPaper(auth.payload, auth.user, parsed.data) }, 'Question paper saved.', 201)
  } catch (err: unknown) {
    if (err instanceof ServiceError) return apiError(err.message, err.status)
    return handleRouteError(err, 'Failed to save the question paper.')
  }
}
