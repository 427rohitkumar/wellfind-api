import { apiSuccess, authorizeRouteWithId, handleRouteError, parseJsonObject } from '@/lib/api'
import { revokeCertificate } from '@/services/certificateService'

export const dynamic = 'force-dynamic'

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await authorizeRouteWithId(request, ctx, { field: 'id', label: 'certificate' })
  if (!auth.ok) return auth.response
  const body = await parseJsonObject(request)
  if (!body.ok) return body.response
  try {
    const certificate = await revokeCertificate(auth.payload, auth.user, auth.entityId, body.data)
    return apiSuccess({ certificate }, 'Certificate revoked.')
  } catch (err) {
    return handleRouteError(err, 'Failed to revoke the certificate.')
  }
}
