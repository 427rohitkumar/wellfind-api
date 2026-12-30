import { getPayload } from 'payload'
import config from '@/payload.config'
import { extractRoles } from '@/lib/auth'
import { notifyUsers } from '@/services/notificationService'

export async function OPTIONS(): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'PATCH, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With',
    },
  })
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    if (!user) {
      return Response.json({ error: 'Authentication required.' }, { status: 401 })
    }
    const roles = extractRoles((user as any).roles, (user as any).role)
    if (!roles.includes('student') && !roles.includes('super_admin')) {
      return Response.json({ error: 'Parent or student access required.' }, { status: 403 })
    }

    const { id } = await context.params
    const reqId = Number(id)
    if (!Number.isFinite(reqId) || reqId <= 0) {
      return Response.json({ error: 'Invalid request ID.' }, { status: 400 })
    }

    const doc = await (payload as any).findByID({
      collection: 'demo-requests',
      id: reqId,
      depth: 0,
      overrideAccess: true,
    })
    if (!doc) {
      return Response.json({ error: 'Request not found.' }, { status: 404 })
    }
    const ownerId = typeof doc.parentUser === 'object' ? doc.parentUser?.id : doc.parentUser
    if (Number(ownerId) !== Number(user.id) && !roles.includes('super_admin')) {
      return Response.json({ error: 'Not authorized to update this request.' }, { status: 403 })
    }

    const body = (await request.json().catch(() => ({}))) as { action?: string; reason?: string }
    const action = body.action

    if (action === 'confirm_fee') {
      if (doc.bookingStatus !== 'confirmed') {
        return Response.json({ error: 'Tuition must be confirmed before confirming the fee.' }, { status: 400 })
      }
      if (!doc.agreedMonthlyFee || Number(doc.agreedMonthlyFee) <= 0) {
        return Response.json({ error: 'Teacher has not set the finalized monthly fee yet.' }, { status: 400 })
      }
      const updated = await (payload as any).update({
        collection: 'demo-requests',
        id: reqId,
        data: {
          parentFeeConfirmed: true,
          parentFeeConfirmedAt: new Date().toISOString(),
        },
        overrideAccess: true,
      })
      const teacherUserId = typeof updated?.teacherUser === 'object' ? updated?.teacherUser?.id : updated?.teacherUser
      if (teacherUserId) {
        await notifyUsers(payload, [teacherUserId], {
          type: 'parent_fee_confirmed',
          title: 'Monthly Fee Confirmed!',
          body: `Parent confirmed the agreed monthly fee of ₹${Number(doc.agreedMonthlyFee).toLocaleString('en-IN')}/month.`,
          entityType: 'demo-requests',
          entityId: updated.id,
          screen: `/teacher-request/${updated.id}`,
          dedupeKey: `fee-confirm-${updated.id}-${Number(doc.agreedMonthlyFee)}`,
        })
      }
      return Response.json({
        message: `Fee of ₹${Number(doc.agreedMonthlyFee).toLocaleString('en-IN')}/month confirmed!`,
        status: updated.status,
      })
    }

    if (doc.bookingStatus === 'confirmed') {
      return Response.json({ error: 'Confirmed tuition cannot be cancelled here.' }, { status: 409 })
    }

    if (action === 'accept' || action === 'decline') {
      const nextStatus = action === 'accept' ? 'accepted' : 'declined'
      const reason = action === 'decline' ? String(body.reason ?? '').trim() : ''
      const updated = await (payload as any).update({
        collection: 'demo-requests',
        id: reqId,
        data: {
          status: nextStatus,
          respondedAt: new Date().toISOString(),
          ...(reason ? { parentNote: reason } : {}),
        },
        overrideAccess: true,
      })

      const teacherUserId = typeof updated?.teacherUser === 'object' ? updated?.teacherUser?.id : updated?.teacherUser
      if (teacherUserId) {
        await notifyUsers(payload, [teacherUserId], {
          type: `parent_request_${nextStatus}`,
          title: action === 'accept' ? 'Parent Accepted Your Request!' : 'Request Update',
          body: action === 'accept'
            ? 'The parent accepted your teaching request. Contact details are now unlocked.'
            : 'The parent declined your teaching request.',
          entityType: 'demo-requests',
          entityId: updated.id,
          screen: `/teacher-request/${updated.id}`,
          dedupeKey: `parent-resp-${updated.id}-${nextStatus}`,
        })
      }

      return Response.json({
        message: action === 'accept' ? 'Teacher request accepted! You can now call directly.' : 'Teacher request declined.',
        status: nextStatus,
      })
    }

    if (action === 'cancel') {
      await (payload as any).update({
        collection: 'demo-requests',
        id: reqId,
        data: { status: 'cancelled', bookingStatus: 'none' },
        overrideAccess: true,
      })
      return Response.json({ message: 'Demo request cancelled.', status: 'cancelled' })
    }

    if (action === 're_request') {
      await (payload as any).update({
        collection: 'demo-requests',
        id: reqId,
        data: { status: 'pending', bookingStatus: 'none' },
        overrideAccess: true,
      })
      return Response.json({ message: 'Demo request re-sent.', status: 'pending' })
    }

    return Response.json({ error: 'Invalid action. Use accept, decline, cancel or re_request.' }, { status: 400 })
  }
  catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to update request.'
    return Response.json({ error: message }, { status: 500 })
  }
}
