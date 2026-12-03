import { apiError, apiSuccess, handleRouteError } from '@/lib/api'
import { parsePositiveIntId } from '@/lib/studentValidation'
import { requireTeacher } from '@/lib/teacherPortalAuth'
import { generateTesterOnlineLink } from '@/services/enquiryTestService'

export const dynamic = 'force-dynamic'

type Ctx = { params: Promise<{ id: string }> }

export async function POST(request: Request, context: Ctx): Promise<Response> {
  try {
    const auth = await requireTeacher(request)
    if (!auth.ok) return auth.response
    const id = parsePositiveIntId((await context.params).id)
    if (!id) return apiError('Invalid test ID.', 400)
    const result = await generateTesterOnlineLink(auth.payload, auth.user, id, request)
    return apiSuccess(result, 'Online test link generated.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to generate online test link.')
  }
}
