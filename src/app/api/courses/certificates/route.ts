import { apiSuccess, handleRouteError, requireSuperAdmin } from '@/lib/api'
import { listCertificates } from '@/services/certificateService'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const auth = await requireSuperAdmin(request)
  if (!auth.ok) return auth.response
  try {
    const q = new URL(request.url).searchParams
    const data = await listCertificates(auth.payload, { q: q.get('q'), status: q.get('status'), page: q.get('page') })
    return apiSuccess(data, 'Certificates loaded.')
  } catch (err) {
    return handleRouteError(err, 'Failed to load certificates.')
  }
}
