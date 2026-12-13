import { apiSuccess, authorizeRouteWithId, handleRouteError } from '@/lib/api'
import { getCertificate } from '@/services/certificateService'

export const dynamic = 'force-dynamic'

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await authorizeRouteWithId(request, ctx, { field: 'id', label: 'certificate' })
  if (!auth.ok) return auth.response
  try {
    return apiSuccess(await getCertificate(auth.payload, auth.entityId), 'Certificate loaded.')
  } catch (err) {
    return handleRouteError(err, 'Failed to load the certificate.')
  }
}
