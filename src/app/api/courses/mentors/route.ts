import { apiError, apiSuccess, handleRouteError, requireActiveUser } from '@/lib/api'
import { canRead } from '@/lib/permissions'

/**
 * GET /api/courses/mentors
 * Returns active skill-based teachers (teacherCategory in ['skill', 'both']) for Course Studio mentor selection.
 */
export async function GET(request: Request): Promise<Response> {
  try {
    const auth = await requireActiveUser(request)
    if (!auth.ok) return auth.response
    if (!canRead(auth.user, 'courses')) {
      return apiError('You do not have access to courses.', 403)
    }

    const res = await (auth.payload as any).find({
      collection: 'teacher-profiles',
      where: {
        teacherCategory: { in: ['skill', 'both'] },
      },
      limit: 200,
      sort: 'name',
      depth: 0,
      overrideAccess: true,
    })

    const mentors = (res?.docs || []).map((doc: Record<string, any>) => ({
      id: doc.id,
      name: String(doc.name || '').trim(),
      qualification: String(doc.qualification || '').trim(),
      primarySubject: String(doc.primarySubject || '').trim(),
      skillTrack: doc.skillTrack || null,
      about: String(doc.about || '').trim(),
    })).filter((m: { name: string }) => Boolean(m.name))

    return apiSuccess({ mentors }, 'Skill mentors loaded.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to load skill mentors.')
  }
}
