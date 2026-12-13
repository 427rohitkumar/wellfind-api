import { apiSuccess, handleRouteError, requireSuperAdmin } from '@/lib/api'
import { listCertificateReview } from '@/services/certificateService'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const auth = await requireSuperAdmin(request)
  if (!auth.ok) return auth.response
  try {
    return apiSuccess(await listCertificateReview(auth.payload), 'Certificate approval list loaded.')
  } catch (err) {
    return handleRouteError(err, 'Failed to load the certificate approval list.')
  }
}
