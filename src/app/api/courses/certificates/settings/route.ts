import { apiSuccess, handleRouteError, parseJsonObject, requireSuperAdmin } from '@/lib/api'
import { getCertificateSettings, saveCertificateSettings } from '@/services/certificateService'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const auth = await requireSuperAdmin(request)
  if (!auth.ok) return auth.response
  try {
    return apiSuccess(await getCertificateSettings(auth.payload), 'Certificate settings loaded.')
  } catch (err) {
    return handleRouteError(err, 'Failed to load certificate settings.')
  }
}

export async function PUT(request: Request) {
  const auth = await requireSuperAdmin(request)
  if (!auth.ok) return auth.response
  const body = await parseJsonObject(request)
  if (!body.ok) return body.response
  try {
    return apiSuccess(await saveCertificateSettings(auth.payload, body.data), 'Certificate settings saved.')
  } catch (err) {
    return handleRouteError(err, 'Failed to save certificate settings.')
  }
}
