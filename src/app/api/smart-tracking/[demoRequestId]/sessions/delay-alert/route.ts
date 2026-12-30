import { getPayload } from 'payload'
import config from '@/payload.config'
import { notifyUsers } from '@/services/notificationService'
import { istDateKey, requireSmartTrackingActiveAsync, verifyDemoRequestAccess } from '@/services/smartTrackingService'

const ALLOWED_DELAYS = new Set([10, 15, 20])

/**
 * POST /api/smart-tracking/[demoRequestId]/sessions/delay-alert
 * Teacher sends a 1-tap traffic delay notice (+10 / +15 / +20 min) to parent/student.
 */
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

    const { demoRequest, role, parentUserId, teacherProfile } = access.data
    const gate = await requireSmartTrackingActiveAsync(payload, access.data)
    if (gate) return gate
    if (role !== 'teacher' && role !== 'admin') {
      return Response.json({ error: 'Only the tutor can send a delay alert.' }, { status: 403 })
    }

    const body = (await request.json().catch(() => ({}))) as { delayMinutes?: number }
    const delayMinutes = Number(body.delayMinutes)
    if (!ALLOWED_DELAYS.has(delayMinutes)) {
      return Response.json({ error: 'delayMinutes must be 10, 15, or 20.' }, { status: 400 })
    }

    const drId = Number(demoRequest.id)
    const todayKey = istDateKey()
    const tutorName = teacherProfile?.fullName || teacherProfile?.name || 'Your tutor'

    await notifyUsers(payload, [parentUserId], {
      type: 'tuition_delay_alert',
      title: `Running ~${delayMinutes} min late`,
      body: `${tutorName} is delayed in traffic and will arrive about ${delayMinutes} minutes late today.`,
      entityType: 'demo-requests',
      entityId: drId,
      screen: `/parent/tracking/${drId}`,
      dedupeKey: `delay:${drId}:${todayKey}:${delayMinutes}`,
    })

    return Response.json({
      message: `Notified parent: running ~${delayMinutes} min late.`,
      delayMinutes,
      sentAt: new Date().toISOString(),
    })
  } catch (err) {
    console.error('[smart-tracking/delay-alert] POST error:', err)
    return Response.json({ error: 'Could not send delay alert.' }, { status: 500 })
  }
}
