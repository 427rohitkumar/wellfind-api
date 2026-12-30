import { getPayload } from 'payload'
import config from '@/payload.config'
import { notifyUsers } from '@/services/notificationService'
import { relId, verifyDemoRequestAccess } from '@/services/smartTrackingService'

export async function GET(
  request: Request,
  context: { params: Promise<{ demoRequestId: string }> },
): Promise<Response> {
  const { demoRequestId } = await context.params
  const payload = await getPayload({ config })
  const { user } = await payload.auth({ headers: request.headers })
  const access = await verifyDemoRequestAccess(payload, demoRequestId, user)
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status })

  const res = await (payload as any).find({
    collection: 'tuition-schedule-requests',
    where: { demoRequest: { equals: Number(access.data.demoRequest.id) } },
    sort: '-createdAt',
    limit: 50,
    depth: 0,
    overrideAccess: true,
  })
  return Response.json({ requests: res.docs ?? [] })
}

export async function POST(
  request: Request,
  context: { params: Promise<{ demoRequestId: string }> },
): Promise<Response> {
  try {
    const { demoRequestId } = await context.params
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    const access = await verifyDemoRequestAccess(payload, demoRequestId, user)
    if (!access.ok) return Response.json({ error: access.error }, { status: access.status })

    const { demoRequest, role, teacherUserId, parentUserId } = access.data
    const body = (await request.json().catch(() => ({}))) as {
      requestType?: 'leave' | 'reschedule' | 'extra_class'
      originalDate?: string
      requestedDate?: string
      requestedSlot?: string
      reason?: string
      autoApprove?: boolean
    }

    const requestType = ['leave', 'reschedule', 'extra_class'].includes(String(body.requestType))
      ? body.requestType!
      : 'reschedule'
    const originalDate = body.originalDate ? String(body.originalDate).trim().slice(0, 16) : ''
    const requestedDate = String(body.requestedDate || '').trim()
    const requestedSlot = body.requestedSlot ? String(body.requestedSlot).trim().slice(0, 80) : ''
    const reason = String(body.reason || '').trim()
    if (!requestedDate || !reason) {
      return Response.json({ error: 'Requested date and reason are required.' }, { status: 400 })
    }

    const drId = Number(demoRequest.id)
    const requestedByRole: 'teacher' | 'parent' = role === 'parent' ? 'parent' : 'teacher'
    const isDirectTeacherReschedule = requestedByRole === 'teacher' && Boolean(body.autoApprove)

    const doc = await (payload as any).create({
      collection: 'tuition-schedule-requests',
      data: {
        demoRequest: drId,
        requestedBy: relId(user?.id)!,
        requestedByRole,
        requestType,
        originalDate,
        requestedDate: requestedDate.slice(0, 16),
        requestedSlot,
        reason: reason.slice(0, 1000),
        status: isDirectTeacherReschedule ? 'approved' : 'pending',
        ...(isDirectTeacherReschedule ? { respondedAt: new Date().toISOString() } : {}),
      },
      overrideAccess: true,
    })

    const label = requestType === 'extra_class' ? 'Extra Class' : requestType === 'leave' ? 'Leave' : 'Reschedule'
    const recipientId = requestedByRole === 'teacher' ? parentUserId : teacherUserId
    const screen = requestedByRole === 'teacher' ? `/parent/tracking/${drId}` : `/(app)/tracking/${drId}`
    const rangeText = originalDate && requestType === 'reschedule' ? `${originalDate} → ${requestedDate}` : requestedDate
    const slotText = requestedSlot ? ` (${requestedSlot})` : ''
    await notifyUsers(payload, [recipientId], {
      type: isDirectTeacherReschedule ? 'tuition_class_rescheduled' : 'tuition_schedule_request',
      title: isDirectTeacherReschedule
        ? (requestType === 'extra_class'
            ? `Extra Class Scheduled (${requestedDate})`
            : requestType === 'leave'
              ? `Class Leave (${requestedDate})`
              : `Class Rescheduled (${rangeText})`)
        : `${label} Request (${rangeText})`,
      body: isDirectTeacherReschedule
        ? (requestType === 'leave'
            ? `Tutor marked leave for ${requestedDate}. ${reason.slice(0, 120)}`
            : `Tutor updated your schedule: ${rangeText}${slotText}. ${reason.slice(0, 120)}`)
        : `${requestedByRole === 'teacher' ? 'Tutor' : 'Parent'} requested a ${label.toLowerCase()}: ${rangeText}${slotText}. ${reason.slice(0, 120)}`,
      entityType: 'demo-requests',
      entityId: drId,
      screen,
      dedupeKey: `schedreq:${doc.id}`,
    })

    return Response.json({
      message: isDirectTeacherReschedule
        ? (requestType === 'extra_class' ? 'Extra class scheduled & parent notified!' : `Rescheduled (${rangeText}) & parent notified!`)
        : `${label} request sent!`,
      request: doc,
    }, { status: 201 })
  } catch (err) {
    console.error('[smart-tracking/schedule-requests] POST error:', err)
    return Response.json({ error: 'Could not submit request.' }, { status: 500 })
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ demoRequestId: string }> },
): Promise<Response> {
  try {
    const { demoRequestId } = await context.params
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    const access = await verifyDemoRequestAccess(payload, demoRequestId, user)
    if (!access.ok) return Response.json({ error: access.error }, { status: access.status })

    const body = (await request.json().catch(() => ({}))) as {
      requestId?: number
      action?: 'approved' | 'rejected'
      responseNote?: string
    }
    if (!body.requestId || (body.action !== 'approved' && body.action !== 'rejected')) {
      return Response.json({ error: 'requestId and valid action (approved/rejected) required.' }, { status: 400 })
    }

    const drId = Number(access.data.demoRequest.id)
    const existing = await (payload as any)
      .findByID({ collection: 'tuition-schedule-requests', id: Number(body.requestId), depth: 0, overrideAccess: true })
      .catch(() => null)
    if (!existing || Number(existing.demoRequest) !== drId) {
      return Response.json({ error: 'Request not found.' }, { status: 404 })
    }

    const updated = await (payload as any).update({
      collection: 'tuition-schedule-requests',
      id: Number(body.requestId),
      data: {
        status: body.action,
        responseNote: body.responseNote ? String(body.responseNote).slice(0, 500) : '',
        respondedAt: new Date().toISOString(),
      },
      overrideAccess: true,
    })

    const targetUserId = relId(existing.requestedBy)
    const targetScreen = existing.requestedByRole === 'parent' ? `/parent/tracking/${drId}` : `/(app)/tracking/${drId}`
    if (targetUserId) {
      await notifyUsers(payload, [targetUserId], {
        type: 'tuition_schedule_response',
        title: `Request ${body.action === 'approved' ? 'Approved' : 'Declined'}`,
        body: `Your ${existing.requestType.replace('_', ' ')} request for ${existing.requestedDate} was ${body.action}.`,
        entityType: 'demo-requests',
        entityId: drId,
        screen: targetScreen,
        dedupeKey: `schedresp:${updated.id}:${body.action}`,
      })
    }

    return Response.json({ message: `Request ${body.action}.`, request: updated })
  } catch (err) {
    console.error('[smart-tracking/schedule-requests] PATCH error:', err)
    return Response.json({ error: 'Could not update request.' }, { status: 500 })
  }
}
