import { getPayload } from 'payload'
import config from '@/payload.config'
import { apiSuccess, handleRouteError } from '@/lib/api'
import { verifyCertificate } from '@/services/certificateService'

export const dynamic = 'force-dynamic'

/** Public (no login): anyone can check a certificate by its ID. Never cached, so a revocation shows at once. */
export async function GET(_request: Request, ctx: { params: Promise<{ certificateId: string }> }) {
  try {
    const payload = await getPayload({ config })
    const { certificateId } = await ctx.params
    const response = apiSuccess(await verifyCertificate(payload, certificateId), 'Certificate found.')
    response.headers.set('Cache-Control', 'no-store')
    return response
  } catch (err) {
    return handleRouteError(err, 'Could not verify the certificate.')
  }
}
