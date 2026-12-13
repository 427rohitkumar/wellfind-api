import { apiSuccess, handleRouteError, requireActiveUser } from '@/lib/api'
import { listStudentCertificates } from '@/services/certificateService'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const auth = await requireActiveUser(request)
  if (!auth.ok) return auth.response
  try {
    return apiSuccess(await listStudentCertificates(auth.payload, auth.user), 'Your certificates loaded.')
  } catch (err) {
    return handleRouteError(err, 'Failed to load your certificates.')
  }
}
