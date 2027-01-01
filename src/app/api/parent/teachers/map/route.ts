import { getPayload } from 'payload'
import config from '@/payload.config'
import { extractRoles } from '@/lib/auth'
import { getTeachersForParentMap } from '@/services/teacherMapService'

export async function OPTIONS(): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With',
    },
  })
}

export async function GET(request: Request): Promise<Response> {
  try {
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    if (!user) return Response.json({ error: 'Authentication required.' }, { status: 401 })

    const roles = extractRoles((user as any).roles, (user as any).role)
    if (!roles.includes('student') && !roles.includes('super_admin')) {
      return Response.json({ error: 'Parent or student access required.' }, { status: 403 })
    }

    const url = new URL(request.url)
    const mode = url.searchParams.get('mode') === 'online' ? 'online' : 'offline'
    const latRaw = url.searchParams.get('lat')
    const lngRaw = url.searchParams.get('lng')
    const radiusRaw = url.searchParams.get('radiusKm')

    const lat = latRaw !== null && latRaw !== '' && Number.isFinite(Number(latRaw)) ? Number(latRaw) : null
    const lng = lngRaw !== null && lngRaw !== '' && Number.isFinite(Number(lngRaw)) ? Number(lngRaw) : null
    const radiusKm = radiusRaw !== null && radiusRaw !== '' && Number.isFinite(Number(radiusRaw)) ? Number(radiusRaw) : 2.5

    const result = await getTeachersForParentMap(payload, user, { mode, lat, lng, radiusKm })
    return Response.json(result)
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load teacher map.'
    return Response.json({ error: message }, { status: 500 })
  }
}
