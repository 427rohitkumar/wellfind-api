import { getPayload } from 'payload'
import config from '@/payload.config'
import { apiSuccess, handleRouteError } from '@/lib/api'
import { getPublicSkillCourseDetail } from '@/services/skillCourseService'

export const dynamic = 'force-dynamic'

/** GET /api/public/courses/[slug] — public course detail + syllabus outline. */
export async function GET(_req: Request, context: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await context.params
    const payload = await getPayload({ config })
    const data = await getPublicSkillCourseDetail(payload, slug)
    return apiSuccess(data, 'Course details loaded.')
  } catch (err) {
    return handleRouteError(err, 'Failed to load course details.')
  }
}
