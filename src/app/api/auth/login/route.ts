import { permissionsFor } from '@/lib/permissions'
import type { Payload } from 'payload'
import { getPayload } from 'payload'
import config from '@/payload.config'

import { extractRoles, getClientIP, isAdminRole, rateLimit } from '@/lib/auth'

/**
 * PostgreSQL error codes that indicate a temporary database lock issue.
 * These are safe to retry — typically caused by schema:push holding an
 * ACCESS EXCLUSIVE lock on the `users` table during dev startup.
 */
const RETRYABLE_DB_CODES = new Set(['54000', '40P01', '57014', '57P01'])

function isRetryableDbError(err: unknown): boolean {
  if (err instanceof Error && 'code' in err) {
    return RETRYABLE_DB_CODES.has(String((err as { code?: string }).code))
  }
  const message = err instanceof Error ? err.message : String(err)
  return (
    message.includes('lock timeout') ||
    message.includes('deadlock detected') ||
    message.includes('canceling statement due to statement timeout')
  )
}

/**
 * Runs an async function with exponential backoff retries for transient
 * database lock errors. Useful during `payload schema:push` on dev startup
 * when the `users` table may be briefly locked.
 */
async function withDbRetry<T>(
  fn: () => Promise<T>,
  { maxRetries = 3, baseDelayMs = 500 }: { maxRetries?: number; baseDelayMs?: number } = {},
): Promise<T> {
  let lastErr: unknown
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn()
    } catch (err) {
      lastErr = err
      if (attempt === maxRetries || !isRetryableDbError(err)) {
        throw err
      }
      const delay = baseDelayMs * Math.pow(2, attempt)
      await new Promise((resolve) => setTimeout(resolve, delay))
    }
  }
  throw lastErr
}

export async function OPTIONS(): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With, X-Active-Role',
    },
  })
}

/**
 * POST /api/auth/login
 * Authenticates a user with email and password using Payload's built-in auth.
 * Returns a JWT token (accessToken) and the user (without sensitive fields).
 * Rate-limited by IP to prevent brute-force attacks.
 */
export async function POST(request: Request): Promise<Response> {
  const ip = getClientIP(request.headers)
  const rateLimitKey = `login:${ip}`

  const limit = rateLimit(rateLimitKey, 5)
  if (!limit.allowed) {
    return Response.json(
      { error: 'Too many login attempts. Please try again later.' },
      { status: 429 }
    )
  }

  let body: { email?: string; identifier?: string; phone?: string; password?: string; rememberMe?: boolean }
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: 'Invalid request body.' }, { status: 400 })
  }

  const rawIdentifier = String(body.email ?? body.identifier ?? body.phone ?? '').trim()
  const { password } = body

  if (!rawIdentifier) {
    return Response.json({ error: 'Email or phone number is required.' }, { status: 400 })
  }
  if (!password || typeof password !== 'string') {
    return Response.json({ error: 'Password is required.' }, { status: 400 })
  }

  try {
    const payload = await getPayload({ config })

    let loginEmail = rawIdentifier.toLowerCase()
    if (!rawIdentifier.includes('@')) {
      const digits = rawIdentifier.replace(/\D/g, '')
      if (digits.length < 7 || digits.length > 15) {
        return Response.json({ error: 'Invalid email/phone or password.' }, { status: 401 })
      }
      const tail10 = digits.length >= 10 ? digits.slice(-10) : digits
      const normalized = rawIdentifier.replace(/[\s()-]/g, '')

      // 1. Direct lookup in users.phone
      let matchedUser: any = null
      const userRes = await (payload as any).find({
        collection: 'users',
        where: {
          or: [
            { phone: { equals: normalized } },
            ...(tail10.length === 10 ? [{ phone: { like: tail10 } }] : []),
          ],
        },
        limit: 2,
        depth: 0,
        overrideAccess: true,
      })
      if (userRes.docs.length === 1) {
        matchedUser = userRes.docs[0]
      } else if (userRes.docs.length === 0) {
        // 2. Fallback for older teacher accounts linked via teacher-enquiries.mobileNumber
        const enqRes = await (payload as any).find({
          collection: 'teacher-enquiries',
          where: {
            or: [
              { mobileNumber: { equals: normalized } },
              ...(tail10.length === 10 ? [{ mobileNumber: { like: tail10 } }] : []),
            ],
          },
          limit: 2,
          depth: 1,
          overrideAccess: true,
        })
        if (enqRes.docs.length === 1 && enqRes.docs[0]?.teacherUser) {
          const tu = enqRes.docs[0].teacherUser
          matchedUser = typeof tu === 'object' ? tu : await (payload as any).findByID({ collection: 'users', id: tu, depth: 0, overrideAccess: true })
        }
      }

      if (!matchedUser?.email) {
        return Response.json({ error: 'Invalid email/phone or password.' }, { status: 401 })
      }
      loginEmail = String(matchedUser.email).toLowerCase()
    }

    const result: any = await withDbRetry(() =>
      payload.login({
        collection: 'users',
        data: { email: loginEmail, password },
      }),
    )

    if (!result.token || !result.user) {
      return Response.json({ error: 'Invalid email or password.' }, { status: 401 })
    }

    const user = result.user as any
    const userRoles = extractRoles(user.roles, user.role)

    // Check account status — suspended or inactive accounts cannot log in
    if (user.status === 'suspended' || user.status === 'inactive') {
      return Response.json(
        { error: 'Account is not active. Please contact support.' },
        { status: 403 }
      )
    }

    return Response.json({
      message: 'Login successful.',
      token: result.token,
      exp: result.exp ?? null,
      rememberMe: Boolean(body.rememberMe),
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        roles: userRoles,
        status: user.status,
        avatar: (user as { avatar?: string | null }).avatar ?? null,
        name: (user as { fullName?: string | null }).fullName ?? null,
        permissions: permissionsFor(user as { role?: string | null; status?: string | null }),
      },
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    return Response.json({ error: message }, { status: 500 })
  }
}