import { getPayload } from 'payload'
import config from '@/payload.config'
import { loginWithMpin } from '@/services/phoneAuthService'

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
    const body = await request.json().catch(() => ({}))
    const result = await loginWithMpin(payload, String(body.identifier ?? body.phone ?? ''), body.mpin)
    return Response.json(result)
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'MPIN login failed.'
    return Response.json({ error: message }, { status: 401 })
  }
}
