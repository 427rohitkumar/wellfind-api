import { apiError, apiSuccess, handleRouteError, parseJsonObject } from '@/lib/api'
import { parsePositiveIntId } from '@/lib/studentValidation'
import { requireTeacher } from '@/lib/teacherPortalAuth'
import { evaluateTesterOnlineSubmission } from '@/services/enquiryTestService'

export const dynamic = 'force-dynamic'

type Ctx = { params: Promise<{ id: string }> }

export async function POST(request: Request, context: Ctx): Promise<Response> {
  try {
    const auth = await requireTeacher(request)
    if (!auth.ok) return auth.response
    const id = parsePositiveIntId((await context.params).id)
    if (!id) return apiError('Invalid test ID.', 400)
    const body = await parseJsonObject(request)
    if (!body.ok) return body.response
    const updated = await evaluateTesterOnlineSubmission(auth.payload, auth.user, id, body.data)
    return apiSuccess(updated, 'Online test evaluation saved.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to save evaluation.')
  }
}
