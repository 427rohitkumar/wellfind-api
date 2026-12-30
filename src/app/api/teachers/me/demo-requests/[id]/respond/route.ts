import { getPayload } from 'payload'
import config from '@/payload.config'
import { extractRoles } from '@/lib/auth'
import { findTeacherProfileForUser } from '@/services/teacherPlanService'
import { formatDemoRequestForTeacher } from '@/services/demoRequestService'
import { notifyUsers } from '@/services/notificationService'

export async function OPTIONS(): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With',
    },
  })
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    if (!user) return Response.json({ error: 'Authentication required.' }, { status: 401 })

    const roles = extractRoles((user as any).roles, (user as any).role)
    if (!roles.includes('teacher') && !roles.includes('super_admin')) {
      return Response.json({ error: 'Teacher access required.' }, { status: 403 })
    }

    const { id } = await context.params
    const requestId = Number(id)
    if (!Number.isFinite(requestId) || requestId <= 0) {
      return Response.json({ error: 'Invalid demo request id.' }, { status: 400 })
    }

    const profile = await findTeacherProfileForUser(payload, user)
    if (!profile) {
      return Response.json({ error: 'Teacher profile not found.' }, { status: 404 })
    }

    const existing = await (payload as any).findByID({
      collection: 'demo-requests',
      id: requestId,
      depth: 0,
      overrideAccess: true,
    }).catch(() => null)

    const teacherRefId = typeof existing?.teacher === 'object' ? existing?.teacher?.id : existing?.teacher
    if (!existing || teacherRefId !== profile.id) {
      return Response.json({ error: 'Demo request not found.' }, { status: 404 })
    }

    const body = await request.json().catch(() => ({}))
    const action = body.action === 'accept' ? 'accepted' : body.action === 'decline' ? 'declined' : null
    if (!action) {
      return Response.json({ error: 'Action must be accept or decline.' }, { status: 400 })
    }

    const updated = await (payload as any).update({
      collection: 'demo-requests',
      id: existing.id,
      data: {
        status: action,
        teacherNote: String(body.teacherNote ?? '').trim() || undefined,
        respondedAt: new Date().toISOString(),
      },
      depth: 1,
      overrideAccess: true,
    })

    const parentUserId = typeof updated?.parentUser === 'object' ? updated?.parentUser?.id : updated?.parentUser
    if (parentUserId) {
      await notifyUsers(payload, [parentUserId], {
        type: `demo_request_${action}`,
        title: action === 'accepted' ? 'Demo Request Accepted!' : 'Demo Request Update',
        body: action === 'accepted'
          ? `${profile.name || 'Your teacher'} accepted your demo request. You can now call directly.`
          : `${profile.name || 'The teacher'} declined your demo request. Try another nearby teacher.`,
        entityType: 'demo-requests',
        entityId: updated.id,
        screen: '/parent/requests',
        dedupeKey: `demo-resp-${updated.id}-${action}`,
      })
    }

    return Response.json({
      message: action === 'accepted' ? 'Demo request accepted!' : 'Demo request declined.',
      request: formatDemoRequestForTeacher(updated, profile),
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to respond to demo request.'
    return Response.json({ error: message }, { status: 400 })
  }
}
