import { getPayload } from 'payload'
import config from '@/payload.config'
import { setUserMpin } from '@/services/phoneAuthService'

export async function OPTIONS(): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With',
    },
  })
}

export async function POST(request: Request): Promise<Response> {
  try {
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    if (!user) {
      return Response.json({ error: 'Authentication required.' }, { status: 401 })
    }
    const body = await request.json().catch(() => ({}))
    const result = await setUserMpin(payload, user.id, body.mpin)
    return Response.json(result)
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Could not set MPIN.'
    return Response.json({ error: message }, { status: 400 })
  }
}
