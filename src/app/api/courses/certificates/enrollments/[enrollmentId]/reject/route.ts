import { apiError, apiSuccess, handleRouteError, parseJsonObject, requireSuperAdmin } from '@/lib/api'
import { parsePositiveIntId } from '@/lib/studentValidation'
import { rejectCertificate } from '@/services/certificateService'

export const dynamic = 'force-dynamic'

export async function POST(request: Request, ctx: { params: Promise<{ enrollmentId: string }> }) {
  const auth = await requireSuperAdmin(request)
  if (!auth.ok) return auth.response
  const enrollmentId = parsePositiveIntId((await ctx.params).enrollmentId)
  if (!enrollmentId) return apiError('Invalid enrollment ID.', 400)
  const body = await parseJsonObject(request)
  if (!body.ok) return body.response
  try {
    return apiSuccess(await rejectCertificate(auth.payload, enrollmentId, body.data), 'Certificate request rejected.')
  } catch (err) {
    return handleRouteError(err, 'Failed to update the certificate request.')
  }
}
