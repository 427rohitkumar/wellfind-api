import { authorizeRouteWithId, handleRouteError } from '@/lib/api'
import { pdfResponse } from '@/lib/certificateResponse'
import { getStudentCertificateDownload } from '@/services/certificateService'

export const dynamic = 'force-dynamic'

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await authorizeRouteWithId(request, ctx, { field: 'id', label: 'certificate', requireAdmin: false })
  if (!auth.ok) return auth.response
  try {
    return pdfResponse(await getStudentCertificateDownload(auth.payload, auth.user, auth.entityId))
  } catch (err) {
    return handleRouteError(err, 'Failed to download the certificate.')
  }
}
