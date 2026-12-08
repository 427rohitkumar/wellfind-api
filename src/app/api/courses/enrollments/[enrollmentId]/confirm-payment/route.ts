import { apiSuccess, handleRouteError, parseJsonObject, requireSuperAdmin } from '@/lib/api'
import { confirmCourseEnrollmentPayment } from '@/services/skillCourseService'

export const dynamic = 'force-dynamic'

export async function POST(request: Request, ctx: { params: Promise<{ enrollmentId: string }> }) {
  const auth = await requireSuperAdmin(request)
  if (!auth.ok) return auth.response
  const { enrollmentId } = await ctx.params
  const body = await parseJsonObject(request)
  if (!body.ok) return body.response
  try {
    const enrollment = await confirmCourseEnrollmentPayment(auth.payload, enrollmentId, body.data as any)
    return apiSuccess({ enrollment }, 'Offline payment confirmed and enrollment activated.')
  } catch (err) {
    return handleRouteError(err, 'Failed to confirm enrollment payment.')
  }
}
