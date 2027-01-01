import { getPayload } from 'payload'
import config from '@/payload.config'
import {
  detectMeetingProvider,
  isValidHttpsMeetingUrl,
  normalizeTeachingMode,
} from '@/lib/onlineClass'
import { istDateKey, verifyDemoRequestAccess } from '@/services/smartTrackingService'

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

    const { demoRequest, role } = access.data
    if (role !== 'teacher' && role !== 'admin') {
      return Response.json(
        { error: 'Only the assigned teacher can set or update the online meeting link.' },
        { status: 403 },
      )
    }

    const body = (await request.json().catch(() => ({}))) as {
      meetingLink?: string | null
      defaultMeetingLink?: string | null
      classMode?: string
      scope?: 'default' | 'today'
    }

    const rawLink = body.meetingLink !== undefined ? body.meetingLink : body.defaultMeetingLink
    const wantsClear = rawLink === null || (typeof rawLink === 'string' && rawLink.trim() === '')
    const cleanedLink = wantsClear ? '' : String(rawLink ?? '').trim()

    if (!wantsClear && rawLink !== undefined && !isValidHttpsMeetingUrl(cleanedLink)) {
      return Response.json(
        { error: 'Please enter a valid https:// meeting link (e.g. Google Meet or Zoom).' },
        { status: 400 },
      )
    }

    const scope: 'default' | 'today' = body.scope === 'today' ? 'today' : 'default'
    const drId = Number(demoRequest.id)

    if (scope === 'today') {
      const todayKey = istDateKey()
      const todayRes = await (payload as any).find({
        collection: 'tuition-daily-sessions',
        where: {
          and: [
            { demoRequest: { equals: drId } },
            { sessionDate: { equals: todayKey } },
            { status: { not_equals: 'cancelled' } },
          ],
        },
        sort: '-createdAt',
        limit: 1,
        depth: 0,
        overrideAccess: true,
      })

      const todaySession = todayRes.docs?.[0] ?? null
      let updatedSession = todaySession
      if (todaySession) {
        updatedSession = await (payload as any).update({
          collection: 'tuition-daily-sessions',
          id: todaySession.id,
          data: {
            meetingLink: wantsClear ? null : cleanedLink,
            sessionMode: wantsClear ? 'offline' : 'online',
          },
          overrideAccess: true,
        })
      }

      return Response.json({
        message: wantsClear
          ? "Today's online link cleared."
          : todaySession
            ? "Today's class link updated."
            : "Today's online link ready. It will be saved when you start class.",
        scope: 'today',
        meetingLink: wantsClear ? null : cleanedLink,
        provider: wantsClear ? 'other' : detectMeetingProvider(cleanedLink),
        classMode: normalizeTeachingMode(demoRequest.classMode),
        defaultMeetingLink: demoRequest.defaultMeetingLink || null,
        todaySession: updatedSession,
      })
    }

    const updateData: Record<string, unknown> = {}
    if (rawLink !== undefined) {
      updateData.defaultMeetingLink = wantsClear ? null : cleanedLink
    }
    if (body.classMode !== undefined) {
      updateData.classMode = normalizeTeachingMode(body.classMode)
    } else if (!wantsClear && rawLink !== undefined && normalizeTeachingMode(demoRequest.classMode) === 'offline') {
      updateData.classMode = 'both'
    }

    const updated = await (payload as any).update({
      collection: 'demo-requests',
      id: drId,
      data: updateData,
      overrideAccess: true,
    })

    const savedLink = updated.defaultMeetingLink || null
    const savedMode = normalizeTeachingMode(updated.classMode)

    return Response.json({
      message: wantsClear
        ? 'Default meeting link cleared.'
        : 'Default online class link saved for this student.',
      scope: 'default',
      classMode: savedMode,
      defaultMeetingLink: savedLink,
      provider: savedLink ? detectMeetingProvider(savedLink) : 'other',
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to update meeting link.'
    return Response.json({ error: message }, { status: 400 })
  }
}
