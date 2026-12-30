import { getPayload } from 'payload'
import config from '@/payload.config'
import { extractRoles } from '@/lib/auth'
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
    if (!roles.includes('student') && !roles.includes('super_admin')) {
      return Response.json({ error: 'Parent or student access required.' }, { status: 403 })
    }

    const { id } = await context.params
    const requestId = Number(id)
    if (!Number.isFinite(requestId) || requestId <= 0) {
      return Response.json({ error: 'Invalid request id.' }, { status: 400 })
    }

    const existing = await (payload as any).findByID({
      collection: 'demo-requests',
      id: requestId,
      depth: 1,
      overrideAccess: true,
    }).catch(() => null)

    const parentRefId = typeof existing?.parentUser === 'object' ? existing?.parentUser?.id : existing?.parentUser
    if (!existing || parentRefId !== user.id) {
      return Response.json({ error: 'Demo request not found.' }, { status: 404 })
    }
    if (existing.status !== 'accepted') {
      return Response.json({ error: 'Teacher must accept the demo request before booking.' }, { status: 400 })
    }
    if (existing.bookingStatus === 'confirmed') {
      return Response.json({ message: 'Tuition is already confirmed.', request: existing })
    }

    const body = await request.json().catch(() => ({}))
    const feeNum = Number(body.agreedMonthlyFee)

    const updated = await (payload as any).update({
      collection: 'demo-requests',
      id: existing.id,
      data: {
        bookingStatus: 'parent_booked',
        parentBookedAt: new Date().toISOString(),
        ...(Number.isFinite(feeNum) && feeNum > 0 ? { agreedMonthlyFee: feeNum } : {}),
      },
      depth: 1,
      overrideAccess: true,
    })

    const teacherUserId = typeof updated?.teacherUser === 'object' ? updated?.teacherUser?.id : updated?.teacherUser
    if (teacherUserId) {
      const reqName = updated?.requirement?.name || (user as any).fullName || 'Parent'
      await notifyUsers(payload, [teacherUserId], {
        type: 'tuition_booking_requested',
        title: 'Parent Wants to Confirm Classes!',
        body: `${reqName} booked you after the demo call. Tap to confirm and start classes.`,
        entityType: 'demo-requests',
        entityId: updated.id,
        screen: `/teacher-request/${updated.id}`,
        dedupeKey: `demo-book-${updated.id}`,
      })
    }

    return Response.json({
      message: 'Booking sent! Waiting for teacher confirmation.',
      request: updated,
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to book teacher.'
    return Response.json({ error: message }, { status: 400 })
  }
}
