import { getPayload } from 'payload'
import config from '@/payload.config'
import { isSuperAdmin, seedSimulationAreas, type SimulationAreaInput } from '@/services/simulationService'

export async function POST(request: Request): Promise<Response> {
  try {
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    if (!user) return Response.json({ error: 'Authentication required.' }, { status: 401 })
    if (!isSuperAdmin(user)) return Response.json({ error: 'Super Admin access only.' }, { status: 403 })

    const body = await request.json().catch(() => ({}))
    const areas = Array.isArray(body?.areas) ? (body.areas as SimulationAreaInput[]) : []
    if (!areas.length) {
      return Response.json({ error: 'Select at least one Patna locality to generate.' }, { status: 400 })
    }

    const created = await seedSimulationAreas(payload, areas)
    return Response.json({
      message: `Generated ${created.teachers} teachers, ${created.students} students (${created.paired} paired Smart Tuitions, ${created.vacant} vacant map dots).`,
      created,
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to generate simulation data.'
    return Response.json({ error: message }, { status: 400 })
  }
}
