import { getPayload } from 'payload'
import config from '@/payload.config'
import { getSimulationStatus, isSuperAdmin } from '@/services/simulationService'

export const dynamic = 'force-dynamic'

export async function GET(request: Request): Promise<Response> {
  try {
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    if (!user) return Response.json({ error: 'Authentication required.' }, { status: 401 })
    if (!isSuperAdmin(user)) return Response.json({ error: 'Super Admin access only.' }, { status: 403 })

    const status = await getSimulationStatus(payload)
    return Response.json(status)
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load simulation status.'
    return Response.json({ error: message }, { status: 500 })
  }
}
