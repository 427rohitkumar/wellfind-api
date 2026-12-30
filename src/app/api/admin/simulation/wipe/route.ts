import { getPayload } from 'payload'
import config from '@/payload.config'
import { isSuperAdmin, wipeSimulationData } from '@/services/simulationService'

export async function POST(request: Request): Promise<Response> {
  try {
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    if (!user) return Response.json({ error: 'Authentication required.' }, { status: 401 })
    if (!isSuperAdmin(user)) return Response.json({ error: 'Super Admin access only.' }, { status: 403 })

    const body = await request.json().catch(() => ({}))
    const result = await wipeSimulationData(payload, String(body?.confirm || ''))
    return Response.json({
      message: `Wiped ${result.deleted.users} simulation users and all linked records.`,
      ...result,
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to wipe simulation data.'
    return Response.json({ error: message }, { status: 400 })
  }
}
