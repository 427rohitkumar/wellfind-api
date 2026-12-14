import { apiError, apiSuccess, handleRouteError, requireActiveUser } from '@/lib/api'
import { canWrite } from '@/lib/permissions'

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ enrollmentId: string }> },
): Promise<Response> {
  try {
    const auth = await requireActiveUser(request)
    if (!auth.ok) return auth.response
    if (!canWrite(auth.user, 'courses')) {
      return apiError('Course write access required.', 403)
    }

    const { enrollmentId } = await params
    const id = Number(enrollmentId)
    if (!Number.isInteger(id) || id <= 0) {
      return apiError('Invalid enrollment ID.', 400)
    }

    const body = (await request.json().catch(() => ({}))) as { isTestRecord?: boolean }
    const existing = await (auth.payload as any).findByID({
      collection: 'course-enrollments',
      id,
      depth: 0,
      overrideAccess: true,
    })
    if (!existing) {
      return apiError('Enrollment not found.', 404)
    }

    const nextValue =
      typeof body.isTestRecord === 'boolean' ? body.isTestRecord : !Boolean(existing.isTestRecord)

    const updated = await (auth.payload as any).update({
      collection: 'course-enrollments',
      id,
      data: { isTestRecord: nextValue },
      overrideAccess: true,
    })

    return apiSuccess(
      {
        id: updated.id,
        isTestRecord: Boolean(updated.isTestRecord),
      },
      nextValue
        ? 'Marked as Test Student (excluded from revenue & analytics).'
        : 'Restored to real student revenue & analytics.',
    )
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to update test record status.')
  }
}
