import { NextRequest, NextResponse } from 'next/server'
import { getPayload } from 'payload'
import configPromise from '@payload-config'
import { authenticateWithGoogle } from '@/services/phoneAuthService'

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      idToken?: string
      signupToken?: string
      role?: string
      fullName?: string
    }
    const payload = await getPayload({ config: configPromise })
    const result = await authenticateWithGoogle(payload, body)
    return NextResponse.json(result, { status: 200 })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Google sign-in failed.'
    return NextResponse.json({ message }, { status: 400 })
  }
}
