import { getPayload } from 'payload'
import config from '@/payload.config'
import { verifyDemoRequestAccess } from '@/services/smartTrackingService'

export async function PATCH(
  request: Request,
  context: { params: Promise<{ demoRequestId: string; sessionId: string }> },
): Promise<Response> {
  try {
    const { demoRequestId, sessionId } = await context.params
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    const access = await verifyDemoRequestAccess(payload, demoRequestId, user)
    if (!access.ok) return Response.json({ error: access.error }, { status: access.status })

    const sId = Number(sessionId)
    const drId = Number(access.data.demoRequest.id)
    const existing = await (payload as any)
      .findByID({ collection: 'tuition-daily-sessions', id: sId, depth: 0, overrideAccess: true })
      .catch(() => null)
    if (!existing || Number(existing.demoRequest) !== drId) {
      return Response.json({ error: 'Session not found.' }, { status: 404 })
    }

    const body = (await request.json().catch(() => ({}))) as {
      homeworkDone?: boolean
      topicCovered?: string
      homeworkAssigned?: string
      focusLevel?: 'high' | 'medium' | 'needs_attention'
      teacherRemarks?: string
      addAttachment?: { title: string; url: string; kind?: 'photo' | 'pdf' | 'note' }
    }

    const patch: Record<string, unknown> = {}
    if (typeof body.homeworkDone === 'boolean') {
      patch.homeworkDone = body.homeworkDone
      patch.homeworkDoneAt = body.homeworkDone ? new Date().toISOString() : null
    }
    if (access.data.role === 'teacher' || access.data.role === 'admin') {
      if (body.topicCovered !== undefined) patch.topicCovered = String(body.topicCovered).slice(0, 300)
      if (body.homeworkAssigned !== undefined) patch.homeworkAssigned = String(body.homeworkAssigned).slice(0, 1500)
      if (body.teacherRemarks !== undefined) patch.teacherRemarks = String(body.teacherRemarks).slice(0, 1000)
      if (['high', 'medium', 'needs_attention'].includes(String(body.focusLevel))) {
        patch.focusLevel = body.focusLevel
      }
    }
    if (body.addAttachment?.title) {
      const current = Array.isArray(existing.attachments) ? existing.attachments : []
      patch.attachments = [
        ...current,
        {
          title: String(body.addAttachment.title).slice(0, 120),
          url: String(body.addAttachment.url || '').slice(0, 500),
          kind: body.addAttachment.kind === 'pdf' || body.addAttachment.kind === 'note' ? body.addAttachment.kind : 'photo',
          uploadedAt: new Date().toISOString(),
        },
      ]
    }

    const updated = await (payload as any).update({
      collection: 'tuition-daily-sessions',
      id: sId,
      data: patch,
      overrideAccess: true,
    })

    return Response.json({ message: 'Session updated.', session: updated })
  } catch (err) {
    console.error('[smart-tracking/session] PATCH error:', err)
    return Response.json({ error: 'Could not update session.' }, { status: 500 })
  }
}
