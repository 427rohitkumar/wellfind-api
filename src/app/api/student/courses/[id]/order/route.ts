import { apiSuccess, handleRouteError, requireActiveUser } from '@/lib/api'
import { createStudentCourseOrder } from '@/services/skillCourseService'

export const dynamic = 'force-dynamic'

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireActiveUser(request)
  if (!auth.ok) return auth.response
  const { id } = await ctx.params
  try {
    const data = await createStudentCourseOrder(auth.payload, auth.user as any, id)
    return apiSuccess(data, data.freeEnrolled ? 'Course activated.' : 'Razorpay order created.')
  } catch (err) {
    return handleRouteError(err, 'Failed to initiate course checkout.')
  }
}
