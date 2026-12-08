import { getPayload } from 'payload'
import config from '@/payload.config'
import { apiError, apiSuccess, handleRouteError } from '@/lib/api'
import { getClientIP, rateLimit } from '@/lib/auth'
import { createCoursePaymentLink, getPublicSkillCourseDetail } from '@/services/skillCourseService'

/** POST /api/public/courses/[slug]/enroll — creates a course enrollment & returns /pay/course/[token] checkout path. */
export async function POST(request: Request, context: { params: Promise<{ slug: string }> }) {
  const ip = getClientIP(request.headers)
  const limit = rateLimit(`public-course-enroll:${ip}`, 12)
  if (!limit.allowed) {
    return apiError('Too many enrollment requests. Please try again in a few minutes.', 429)
  }

  try {
    const { slug } = await context.params
    const body = (await request.json().catch(() => ({}))) as {
      studentName?: string
      studentEmail?: string
      studentPhone?: string
      studentCity?: string
    }
    const payload = await getPayload({ config })
    const { course } = await getPublicSkillCourseDetail(payload, slug)
    const result = await createCoursePaymentLink(payload, course.id, {
      studentName: String(body.studentName || ''),
      studentEmail: String(body.studentEmail || ''),
      studentPhone: String(body.studentPhone || ''),
      studentCity: String(body.studentCity || ''),
    })
    return apiSuccess(result, 'Enrollment checkout ready.', 201)
  } catch (err) {
    return handleRouteError(err, 'Could not start course enrollment.')
  }
}
