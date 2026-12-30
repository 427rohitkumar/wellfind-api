import { getPayload } from 'payload'
import config from '@/payload.config'
import { getClientIP, rateLimit } from '@/lib/auth'
import { verifyPhoneOtp } from '@/services/phoneAuthService'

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
  const limit = rateLimit(`phone-otp-verify:${ip}`, 15)
  if (!limit.allowed) {
    return Response.json({ error: 'Too many verification attempts. Please try again later.' }, { status: 429 })
  }

  let body: { phone?: string; otp?: string; signupToken?: string; role?: string; fullName?: string }
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: 'Invalid request body.' }, { status: 400 })
  }

  try {
    const payload = await getPayload({ config })
    const result = await verifyPhoneOtp(payload, {
      phone: String(body.phone ?? ''),
      otp: body.otp,
      signupToken: body.signupToken,
      role: body.role,
      fullName: body.fullName,
    })
    return Response.json(result)
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'OTP verification failed.'
    const status = message.includes('not active')
      ? 403
      : message.includes('Invalid') || message.includes('expired') || message.includes('valid') || message.includes('No active') || message.includes('Too many')
        ? 400
        : 500
    return Response.json({ error: message }, { status })
  }
}
