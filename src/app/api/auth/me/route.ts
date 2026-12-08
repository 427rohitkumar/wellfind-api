import type { Payload } from 'payload'
import { getPayload } from 'payload'
import config from '@/payload.config'

import { permissionsFor } from '@/lib/permissions'
import { extractRoles } from '@/lib/auth'

/**
 * GET /api/auth/me
 * Returns the authenticated user's account details.
 * Requires a valid Bearer token in the Authorization header.
 */
export async function GET(request: Request): Promise<Response> {
  try {
    const payload = await getPayload({ config })

    const result: any = await (payload as any).auth({
      req: request as unknown as { headers: Headers },
      headers: request.headers,
    })
    const { user } = result

    if (!user) {
      return Response.json({ error: 'Not authenticated.' }, { status: 401 })
    }

    const u = user as any
    const userRoles = extractRoles(u.roles, u.role)

    return Response.json({
      user: {
        id: u.id,
        email: u.email,
        role: u.role,
        roles: userRoles,
        contentClasses: Array.isArray(u.contentClasses) ? u.contentClasses : [],
        status: u.status,
        avatar: u.avatar ?? null,
        name: u.fullName ?? null,
        phone: u.phone ?? null,
        permissions: permissionsFor(u),
        createdAt: u.createdAt,
        updatedAt: u.updatedAt,
      },
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    return Response.json({ error: message }, { status: 500 })
  }
}

/**
 * PATCH /api/auth/me
 * Allows the authenticated user to update their own basic profile fields (fullName, phone).
 */
export async function PATCH(request: Request): Promise<Response> {
  try {
    const payload = await getPayload({ config })
    const result: any = await (payload as any).auth({
      req: request as unknown as { headers: Headers },
      headers: request.headers,
    })
    const { user } = result
    if (!user) {
      return Response.json({ error: 'Not authenticated.' }, { status: 401 })
    }

    let body: { fullName?: string; name?: string; phone?: string }
    try {
      body = await request.json()
    } catch {
      return Response.json({ error: 'Invalid request body.' }, { status: 400 })
    }

    const data: Record<string, unknown> = {}
    const nextName = (body.fullName ?? body.name)?.trim()
    if (nextName !== undefined) {
      if (!nextName) {
        return Response.json({ error: 'Full name cannot be empty.' }, { status: 400 })
      }
      data.fullName = nextName.slice(0, 100)
    }
    if (body.phone !== undefined) {
      data.phone = String(body.phone || '').trim().slice(0, 20)
    }

    const updated = (await (payload as any).update({
      collection: 'users',
      id: user.id,
      data,
      context: { skipAccountMail: true },
      overrideAccess: true,
    })) as any

    const userRoles = extractRoles(updated.roles, updated.role)
    return Response.json({
      user: {
        id: updated.id,
        email: updated.email,
        role: updated.role,
        roles: userRoles,
        contentClasses: Array.isArray(updated.contentClasses) ? updated.contentClasses : [],
        status: updated.status,
        avatar: updated.avatar ?? null,
        name: updated.fullName ?? null,
        phone: updated.phone ?? null,
        permissions: permissionsFor(updated),
        createdAt: updated.createdAt,
        updatedAt: updated.updatedAt,
      },
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    return Response.json({ error: message }, { status: 400 })
  }
}