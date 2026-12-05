import { apiSuccess, handleRouteError, parseJsonObject, requireSuperAdmin } from '@/lib/api'
import { assignQuestionPaper, listAssignCandidates } from '@/services/enquiryTestService'

export const dynamic = 'force-dynamic'

/** GET /api/admin/enquiry-tests/assign?class= : students who can be given a test. */
export async function GET(request: Request): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    return apiSuccess(await listAssignCandidates(auth.payload, new URL(request.url).searchParams), 'Students fetched successfully.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to fetch students.')
  }
}

/** POST /api/admin/enquiry-tests/assign  { questionPaper, mode, tester, scheduledAt, students: [{ studentEnquiryId, venue? }], schedulingNote?, waivePayment? } */
export async function POST(request: Request): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    const body = await parseJsonObject(request)
    if (!body.ok) return body.response
    return apiSuccess(await assignQuestionPaper(auth.payload, body.data, auth.user), 'Test assignment finished.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to assign the test.')
  }
}
