import { apiSuccess, authorizeRouteWithId, handleRouteError } from '@/lib/api'
import { generateStaffOnlineLink } from '@/services/enquiryTestService'

export const dynamic = 'force-dynamic'

type Ctx = { params: Promise<{ id: string }> }

/** POST /api/admin/enquiry-tests/:id/online-link : link, PIN and WhatsApp message of an online test. */
export async function POST(request: Request, context: Ctx): Promise<Response> {
  try {
    const auth = await authorizeRouteWithId(request, context, { field: 'id', label: 'test' })
    if (!auth.ok) return auth.response
    return apiSuccess(await generateStaffOnlineLink(auth.payload, auth.entityId, auth.user, request), 'Online test link generated.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to generate online test link.')
  }
}
