import { getPayload } from 'payload'
import config from '@/payload.config'
import { notifyUsers } from '@/services/notificationService'
import { verifyDemoRequestAccess } from '@/services/smartTrackingService'

export async function POST(
  request: Request,
  context: { params: Promise<{ demoRequestId: string; sessionId: string }> },
): Promise<Response> {
  try {
    const { demoRequestId, sessionId } = await context.params
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    const access = await verifyDemoRequestAccess(payload, demoRequestId, user)
    if (!access.ok) return Response.json({ error: access.error }, { status: access.status })

    const { demoRequest, role, parentUserId, teacherProfile } = access.data
    if (role !== 'teacher' && role !== 'admin') {
      return Response.json({ error: 'Only the tutor can end a class.' }, { status: 403 })
    }

    const sId = Number(sessionId)
    const drId = Number(demoRequest.id)
    const existing = await (payload as any)
      .findByID({ collection: 'tuition-daily-sessions', id: sId, depth: 0, overrideAccess: true })
      .catch(() => null)
    if (!existing || Number(existing.demoRequest) !== drId) {
      return Response.json({ error: 'Session not found.' }, { status: 404 })
    }

    const body = (await request.json().catch(() => ({}))) as {
      topicCovered?: string
      homeworkAssigned?: string
      focusLevel?: 'high' | 'medium' | 'needs_attention'
      teacherRemarks?: string
      voiceSummaryUrl?: string
      attachments?: Array<{ title?: string; url?: string; kind?: 'photo' | 'pdf' | 'note' }>
    }

    const now = new Date()
    const checkInMs = existing.checkInAt ? Date.parse(existing.checkInAt) : now.getTime()
    const durationMinutes = Math.max(1, Math.round((now.getTime() - checkInMs) / 60_000))
    const validFocus = ['high', 'medium', 'needs_attention'].includes(String(body.focusLevel))
      ? body.focusLevel
      : existing.focusLevel

    const mergedAttachments = Array.isArray(body.attachments)
      ? body.attachments
          .filter(a => a && (a.url || a.title))
          .map(a => ({
            title: String(a.title || 'Attachment').slice(0, 120),
            url: String(a.url || '').slice(0, 500),
            kind: a.kind === 'pdf' || a.kind === 'note' ? a.kind : 'photo',
            uploadedAt: now.toISOString(),
          }))
      : existing.attachments

    const updated = await (payload as any).update({
      collection: 'tuition-daily-sessions',
      id: sId,
      data: {
        status: 'completed',
        checkOutAt: now.toISOString(),
        durationMinutes,
        ...(body.topicCovered !== undefined ? { topicCovered: String(body.topicCovered).slice(0, 300) } : {}),
        ...(body.homeworkAssigned !== undefined ? { homeworkAssigned: String(body.homeworkAssigned).slice(0, 1500) } : {}),
        ...(validFocus ? { focusLevel: validFocus } : {}),
        ...(body.teacherRemarks !== undefined ? { teacherRemarks: String(body.teacherRemarks).slice(0, 1000) } : {}),
        ...(body.voiceSummaryUrl ? { voiceSummaryUrl: String(body.voiceSummaryUrl).trim().slice(0, 600) } : {}),
        ...(mergedAttachments ? { attachments: mergedAttachments } : {}),
      },
      overrideAccess: true,
    })

    const tutorName = teacherProfile?.fullName || teacherProfile?.name || 'Your tutor'
    const topicPart = updated.topicCovered ? ` · Topic: ${updated.topicCovered}` : ''
    const hwPart = updated.homeworkAssigned ? ' · Homework added' : ''
    const voicePart = updated.voiceSummaryUrl ? ' · Voice summary added' : ''
    await notifyUsers(payload, [parentUserId], {
      type: 'tuition_class_ended',
      title: `Class Ended (${durationMinutes} min)`,
      body: `${tutorName} completed today's class${topicPart}${hwPart}${voicePart}.`,
      entityType: 'demo-requests',
      entityId: drId,
      screen: `/parent/tracking/${drId}`,
      dedupeKey: `checkout:${sId}`,
    })

    return Response.json({ message: 'Class completed & logged!', session: updated })
  } catch (err) {
    console.error('[smart-tracking/check-out] POST error:', err)
    return Response.json({ error: 'Could not end class.' }, { status: 500 })
  }
}
