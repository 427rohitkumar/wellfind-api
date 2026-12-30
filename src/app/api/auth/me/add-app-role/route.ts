import { apiError, apiSuccess, handleRouteError, requireActiveUser } from '@/lib/api'
import { extractRoles } from '@/lib/auth'
import { permissionsFor } from '@/lib/permissions'

const ALLOWED_SELF_ROLES = new Set(['teacher', 'student'])

/**
 * POST /api/auth/me/add-app-role
 * Appends 'teacher' or 'student' to the signed-in user's `roles` array
 * without changing their primary `role` (e.g., preserves `super_admin`/staff roles).
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const auth = await requireActiveUser(request)
    if (!auth.ok) return auth.response

    const body = (await request.json().catch(() => ({}))) as { role?: unknown }
    const requestedRole = typeof body.role === 'string' ? body.role.trim().toLowerCase() : ''

    if (!ALLOWED_SELF_ROLES.has(requestedRole)) {
      return apiError('Only "teacher" or "student" roles can be added from the app.', 400)
    }

    const existingUser = await (auth.payload as any).findByID({
      collection: 'users',
      id: auth.user.id,
      depth: 0,
      overrideAccess: true,
    })

    const currentRoles = extractRoles(existingUser)
    const nextRoles = currentRoles.includes(requestedRole as any)
      ? currentRoles
      : [...currentRoles, requestedRole]

    const updated =
      nextRoles.length !== currentRoles.length
        ? await (auth.payload as any).update({
            collection: 'users',
            id: auth.user.id,
            data: { roles: nextRoles },
            overrideAccess: true,
            context: { skipAccountMail: true },
          })
        : existingUser

    const roles = extractRoles(updated)
    return apiSuccess(
      {
        added: nextRoles.length !== currentRoles.length,
        role: requestedRole,
        user: {
          id: updated.id,
          email: updated.email,
          phone: updated.phone ?? null,
          role: updated.role,
          roles,
          name: updated.fullName ?? null,
          avatar: updated.avatar ?? null,
          status: updated.status,
          hasMpin: Boolean(updated.mpinHash),
          permissions: permissionsFor(updated),
        },
      },
      `Account ready for ${requestedRole === 'teacher' ? 'Teacher' : 'Parent / Student'} mode.`,
    )
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to add app role.')
  }
}
