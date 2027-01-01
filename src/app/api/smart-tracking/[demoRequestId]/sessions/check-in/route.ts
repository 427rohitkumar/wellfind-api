import { getPayload } from 'payload'
import config from '@/payload.config'
import { isValidHttpsMeetingUrl, normalizeSessionMode } from '@/lib/onlineClass'
import { notifyUsers } from '@/services/notificationService'
import {
  computeLateStatus,
  haversineMeters,
  istDateKey,
  isWithinProximity,
  requireSmartTrackingActiveAsync,
  verifyDemoRequestAccess,
} from '@/services/smartTrackingService'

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

    const { demoRequest, role, teacherUserId, parentUserId, teacherProfile, requirement } = access.data
    const gate = await requireSmartTrackingActiveAsync(payload, access.data)
    if (gate) return gate
    if (role !== 'teacher' && role !== 'admin') {
      return Response.json({ error: 'Only the tutor can start a class.' }, { status: 403 })
    }

    const body = (await request.json().catch(() => ({}))) as {
      latitude?: number
      longitude?: number
      topicCovered?: string
      sessionMode?: 'offline' | 'online'
      meetingLink?: string
    }
    const sessionMode = normalizeSessionMode(body.sessionMode)
    const isOnlineSession = sessionMode === 'online'
    const rawMeetingLink = typeof body.meetingLink === 'string' ? body.meetingLink.trim() : ''
    if (rawMeetingLink && !isValidHttpsMeetingUrl(rawMeetingLink)) {
      return Response.json(
        { error: 'Please provide a valid https:// meeting link.' },
        { status: 400 },
      )
    }
    const resolvedMeetingLink = isOnlineSession
      ? (rawMeetingLink || (isValidHttpsMeetingUrl(demoRequest.defaultMeetingLink) ? String(demoRequest.defaultMeetingLink).trim() : ''))
      : ''
    const now = new Date()
    const todayKey = istDateKey(now)
    const drId = Number(demoRequest.id)

    // Auto-close any stale unclosed session from a previous day so it never blocks today's punch-in.
    const staleRes = await (payload as any).find({
      collection: 'tuition-daily-sessions',
      where: {
        and: [
          { demoRequest: { equals: drId } },
          { sessionDate: { not_equals: todayKey } },
          { status: { in: ['in_progress', 'late'] } },
        ],
      },
      limit: 10,
      depth: 0,
      overrideAccess: true,
    })
    for (const stale of staleRes.docs ?? []) {
      await (payload as any).update({
        collection: 'tuition-daily-sessions',
        id: stale.id,
        data: {
          status: 'cancelled',
          teacherRemarks: stale.teacherRemarks || 'Previous day session auto-closed (not checked out).',
        },
        overrideAccess: true,
      }).catch(() => undefined)
    }

    // Prevent duplicate active sessions on the SAME day only.
    const existing = await (payload as any).find({
      collection: 'tuition-daily-sessions',
      where: {
        and: [
          { demoRequest: { equals: drId } },
          { sessionDate: { equals: todayKey } },
          { status: { in: ['in_progress', 'late'] } },
        ],
      },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    if (existing.docs?.[0]) {
      return Response.json({ error: 'Today\'s class is already in progress.', session: existing.docs[0] }, { status: 409 })
    }

    let distanceMeters: number | null = null
    let proximityVerified = false
    const hasTeacherCoords = typeof body.latitude === 'number' && typeof body.longitude === 'number'
    const hasStudentCoords = typeof requirement?.latitude === 'number' && typeof requirement?.longitude === 'number'
    if (!isOnlineSession && hasTeacherCoords && hasStudentCoords) {
      distanceMeters = haversineMeters(body.latitude!, body.longitude!, requirement.latitude, requirement.longitude)
      proximityVerified = isWithinProximity(distanceMeters, 300)
    }

    const preferredSlot = demoRequest.preferredSlot || requirement?.preferredTiming || ''
    const { isLate, lateMinutes } = computeLateStatus(preferredSlot, now)

    const session = await (payload as any).create({
      collection: 'tuition-daily-sessions',
      data: {
        demoRequest: drId,
        teacherUser: teacherUserId,
        parentUser: parentUserId,
        sessionDate: todayKey,
        status: isLate ? 'late' : 'in_progress',
        sessionMode,
        ...(resolvedMeetingLink ? { meetingLink: resolvedMeetingLink } : {}),
        checkInAt: now.toISOString(),
        ...(!isOnlineSession && hasTeacherCoords ? { checkInLat: body.latitude, checkInLng: body.longitude } : {}),
        ...(!isOnlineSession && distanceMeters !== null ? { distanceMeters } : {}),
        proximityVerified: isOnlineSession ? false : proximityVerified,
        isLate,
        lateMinutes,
        ...(body.topicCovered ? { topicCovered: String(body.topicCovered).slice(0, 300) } : {}),
      },
      overrideAccess: true,
    })

    const tutorName = teacherProfile?.fullName || teacherProfile?.name || 'Your tutor'
    const timeLabel = now.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' })
    const proximityTag = isOnlineSession
      ? ' · Online Class'
      : distanceMeters !== null ? (proximityVerified ? ' · GPS Verified' : ` · ${distanceMeters}m away`) : ''
    const title = isLate
      ? `Late ${isOnlineSession ? 'Online ' : ''}Class Start (+${lateMinutes} min)`
      : isOnlineSession ? 'Online Class Started' : 'Class Started'
    const msg = isLate
      ? `${tutorName} started class at ${timeLabel} (${lateMinutes} min after slot)${proximityTag}.`
      : `${tutorName} started class at ${timeLabel}${proximityTag}.`

    await notifyUsers(payload, [parentUserId], {
      type: isLate ? 'tuition_class_late' : 'tuition_class_started',
      title,
      body: msg,
      entityType: 'demo-requests',
      entityId: drId,
      screen: `/parent/tracking/${drId}`,
      dedupeKey: `checkin:${session.id}`,
    })

    return Response.json({ message: 'Class started!', session }, { status: 201 })
  } catch (err) {
    console.error('[smart-tracking/check-in] POST error:', err)
    return Response.json({ error: 'Could not start class.' }, { status: 500 })
  }
}
