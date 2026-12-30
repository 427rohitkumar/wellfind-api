import { getPayload } from 'payload'
import config from '@/payload.config'
import { getClientIP, rateLimit } from '@/lib/auth'
import { sendPhoneOtp } from '@/services/phoneAuthService'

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
  const ip = getClientIP(request.headers)
  const limit = rateLimit(`phone-otp-send:${ip}`, 10)
  if (!limit.allowed) {
    return Response.json({ error: 'Too many OTP requests. Please try again later.' }, { status: 429 })
  }

  let body: { phone?: string }
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: 'Invalid request body.' }, { status: 400 })
  }

  try {
    const payload = await getPayload({ config })
    const result = await sendPhoneOtp(payload, String(body.phone ?? ''))
    return Response.json(result)
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to send OTP.'
    const status = message.includes('wait') ? 429 : message.includes('valid phone') ? 400 : 500
    return Response.json({ error: message }, { status })
  }
}
