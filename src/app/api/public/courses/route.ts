import { getPayload } from 'payload'
import config from '@/payload.config'
import { apiSuccess, handleRouteError } from '@/lib/api'
import { listPublishedCourseCatalog } from '@/services/skillCourseService'

export const dynamic = 'force-dynamic'

/** GET /api/public/courses — public published skill-based courses catalog for wellfindacademic.com/courses. */
export async function GET() {
  try {
    const payload = await getPayload({ config })
    const data = await listPublishedCourseCatalog(payload)
    return apiSuccess(data, 'Courses loaded.')
  } catch (err) {
    return handleRouteError(err, 'Failed to load courses.')
  }
}
