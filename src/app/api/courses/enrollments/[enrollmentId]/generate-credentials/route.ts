import { apiSuccess, handleRouteError, requireSuperAdmin } from '@/lib/api'
import { generateStudentCredentialsForEnrollment } from '@/services/skillCourseService'

export const dynamic = 'force-dynamic'

export async function POST(request: Request, ctx: { params: Promise<{ enrollmentId: string }> }) {
  const auth = await requireSuperAdmin(request)
  if (!auth.ok) return auth.response
  const { enrollmentId } = await ctx.params
  try {
    const result = await generateStudentCredentialsForEnrollment(auth.payload, enrollmentId)
    return apiSuccess(result, 'Student portal credentials generated and sent.')
  } catch (err) {
    return handleRouteError(err, 'Failed to generate student credentials.')
  }
}
