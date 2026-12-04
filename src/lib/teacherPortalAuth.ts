import { apiError, requireActiveUser, type AuthUserRecord } from '@/lib/api'
import { userHasRole } from '@/lib/auth'
import { resolveActiveRole } from '@/lib/permissions'
import type { Payload } from 'payload'

/** Authenticates the request and requires an active account with the `teacher` role. */
export async function requireTeacher(
  request: Request,
): Promise<{ ok: true; payload: Payload; user: AuthUserRecord } | { ok: false; response: Response }> {
  const auth = await requireActiveUser(request)
  if (!auth.ok) return auth
  if (!userHasRole(auth.user, 'teacher')) {
    return { ok: false, response: apiError('This area is for teacher accounts only.', 403) }
  }
  const activeRole = resolveActiveRole(auth.user, request)
  if (activeRole && activeRole !== 'teacher') {
    return { ok: false, response: apiError('Switch to your Teacher role to access the teacher portal.', 403) }
  }
  return auth
}
