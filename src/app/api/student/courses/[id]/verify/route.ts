import { apiSuccess, handleRouteError, parseJsonObject, requireActiveUser } from '@/lib/api'
import { verifyStudentCoursePayment } from '@/services/skillCourseService'

export const dynamic = 'force-dynamic'

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireActiveUser(request)
  if (!auth.ok) return auth.response
  const { id } = await ctx.params
  const body = await parseJsonObject(request)
  if (!body.ok) return body.response
  try {
    const data = await verifyStudentCoursePayment(auth.payload, auth.user as any, id, body.data as any)
    return apiSuccess(data, 'Payment verified and course unlocked.')
  } catch (err) {
    return handleRouteError(err, 'Failed to verify course payment.')
  }
}
