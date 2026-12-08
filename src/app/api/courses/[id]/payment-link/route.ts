import { apiError, apiSuccess, handleRouteError, parseJsonObject, requireActiveUser } from '@/lib/api'
import { can, resolveActiveRole, userAssignedRoles } from '@/lib/permissions'
import { createCoursePaymentLink } from '@/services/skillCourseService'

export const dynamic = 'force-dynamic'

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireActiveUser(request)
  if (!auth.ok) return auth.response
  const activeRole = resolveActiveRole(auth.user, request)
  const allowed = can(auth.user, 'courses', 'write', activeRole) || userAssignedRoles(auth.user).includes('teacher')
  if (!allowed) return apiError('You do not have permission to generate course payment links.', 403)

  const { id } = await ctx.params
  const body = await parseJsonObject(request)
  if (!body.ok) return body.response

  try {
    const data = await createCoursePaymentLink(auth.payload, id, body.data as any)
    return apiSuccess(data, 'Course payment link generated.', 201)
  } catch (err) {
    return handleRouteError(err, 'Failed to generate course payment link.')
  }
}
