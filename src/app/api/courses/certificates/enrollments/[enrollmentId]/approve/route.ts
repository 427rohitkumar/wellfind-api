import { apiError, apiSuccess, getPublicWebBaseUrl, handleRouteError, parseJsonObject, requireSuperAdmin } from '@/lib/api'
import { parsePositiveIntId } from '@/lib/studentValidation'
import { approveCertificate } from '@/services/certificateService'

export const dynamic = 'force-dynamic'

export async function POST(request: Request, ctx: { params: Promise<{ enrollmentId: string }> }) {
  const auth = await requireSuperAdmin(request)
  if (!auth.ok) return auth.response
  const enrollmentId = parsePositiveIntId((await ctx.params).enrollmentId)
  if (!enrollmentId) return apiError('Invalid enrollment ID.', 400)
  const body = await parseJsonObject(request, { allowEmpty: true })
  if (!body.ok) return body.response
  try {
    const data = await approveCertificate(auth.payload, auth.user, enrollmentId, body.data, getPublicWebBaseUrl(request))
    const message = data.alreadyIssued ? 'Certificate was already issued.' : 'Certificate issued.'
    return apiSuccess(data, message, data.alreadyIssued ? 200 : 201)
  } catch (err) {
    return handleRouteError(err, 'Failed to update the certificate request.')
  }
}
