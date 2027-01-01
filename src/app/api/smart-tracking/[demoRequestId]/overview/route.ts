import { getPayload } from 'payload'
import config from '@/payload.config'
import {
  annotateTestTrends,
  buildWeeklyTimetable,
  computeMonthlyFeeLedger,
  computeSmartTrackingEntitlement,
  computeSyllabusSummary,
  computeWeakTopics,
  istDateKey,
  istMonthKey,
  verifyDemoRequestAccess,
} from '@/services/smartTrackingService'

export async function GET(
  request: Request,
  context: { params: Promise<{ demoRequestId: string }> },
): Promise<Response> {
  try {
    const { demoRequestId } = await context.params
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    const access = await verifyDemoRequestAccess(payload, demoRequestId, user)
    if (!access.ok) return Response.json({ error: access.error }, { status: access.status })

    const { demoRequest, role, teacherProfile, requirement } = access.data
    const url = new URL(request.url)
    const monthKey = url.searchParams.get('month')?.match(/^\d{4}-\d{2}$/)
      ? String(url.searchParams.get('month'))
      : istMonthKey()
    const todayKey = istDateKey()
    const drId = Number(demoRequest.id)

    const [sessionsRes, syllabusRes, testsRes, paymentsRes, schedRes] = await Promise.all([
      (payload as any).find({
        collection: 'tuition-daily-sessions',
        where: { demoRequest: { equals: drId } },
        sort: '-createdAt',
        limit: 100,
        depth: 0,
        overrideAccess: true,
      }),
      (payload as any).find({
        collection: 'tuition-syllabus-items',
        where: { demoRequest: { equals: drId } },
        sort: 'position',
        limit: 200,
        depth: 0,
        overrideAccess: true,
      }),
      (payload as any).find({
        collection: 'tuition-tests',
        where: { demoRequest: { equals: drId } },
        sort: '-testDate',
        limit: 100,
        depth: 0,
        overrideAccess: true,
      }),
      (payload as any).find({
        collection: 'tuition-fee-payments',
        where: { demoRequest: { equals: drId } },
        sort: '-createdAt',
        limit: 60,
        depth: 0,
        overrideAccess: true,
      }),
      (payload as any).find({
        collection: 'tuition-schedule-requests',
        where: { demoRequest: { equals: drId } },
        sort: '-createdAt',
        limit: 50,
        depth: 0,
        overrideAccess: true,
      }),
    ])

    const sessions = sessionsRes.docs ?? []
    const syllabusItems = syllabusRes.docs ?? []
    const testsWithTrends = annotateTestTrends(testsRes.docs ?? [])
    const payments = paymentsRes.docs ?? []
    const scheduleRequests = schedRes.docs ?? []

    const teachingSchedule = teacherProfile?.teachingSchedule || 'mon_fri'
    const preferredSlot = demoRequest.preferredSlot || requirement?.preferredTiming || 'Flexible'
    const todaySession = sessions.find((s: any) => s.sessionDate === todayKey && s.status !== 'cancelled') ?? null
    const activeSession = sessions.find(
      (s: any) => s.sessionDate === todayKey && (s.status === 'in_progress' || s.status === 'late'),
    ) ?? null
    const timetable = buildWeeklyTimetable(teachingSchedule, preferredSlot, sessions)
    const syllabusSummary = computeSyllabusSummary(syllabusItems)
    const weakTopics = computeWeakTopics(testsWithTrends)
    const agreedMonthlyFee = Number(demoRequest.agreedMonthlyFee) || 0
    const feeLedger = computeMonthlyFeeLedger({
      monthKey,
      sessions,
      payments,
      agreedMonthlyFee,
      teachingSchedule,
    })

    const teacherUser = typeof teacherProfile?.user === 'object' && teacherProfile.user ? teacherProfile.user : null
    const parentUser = typeof demoRequest.parentUser === 'object' && demoRequest.parentUser ? demoRequest.parentUser : null
    const entitlement = computeSmartTrackingEntitlement(demoRequest, teacherProfile, payments)

    return Response.json({
      role,
      monthKey,
      todayKey,
      entitlement,
      tuition: {
        id: drId,
        studentName: requirement?.name || parentUser?.fullName || parentUser?.name || 'Student',
        studentClass: requirement?.studentClass || '',
        board: requirement?.board || '',
        locality: requirement?.locality || '',
        teacherName: teacherProfile?.fullName || teacherProfile?.name || teacherUser?.fullName || teacherUser?.name || 'Tutor',
        subject: teacherProfile?.primarySubject || 'All Subjects',
        teachingSchedule,
        preferredSlot,
        agreedMonthlyFee,
        saasOptIn: Boolean(teacherProfile?.saasOptIn),
        classMode: demoRequest.classMode || 'offline',
        defaultMeetingLink: demoRequest.defaultMeetingLink || null,
        classStartedAt: demoRequest.classStartedAt || null,
        hasStudentLocation: typeof requirement?.latitude === 'number' && typeof requirement?.longitude === 'number',
        ...(role === 'teacher'
          ? {
              studentCoords: typeof requirement?.latitude === 'number' && typeof requirement?.longitude === 'number'
                ? { latitude: requirement.latitude, longitude: requirement.longitude }
                : null,
              teacherCoords: typeof teacherProfile?.latitude === 'number' && typeof teacherProfile?.longitude === 'number'
                ? { latitude: teacherProfile.latitude, longitude: teacherProfile.longitude }
                : null,
            }
          : {}),
      },
      activeSession,
      todaySession,
      sessions: sessions.slice(0, 30),
      timetable,
      syllabus: {
        summary: syllabusSummary,
        items: syllabusItems,
      },
      tests: testsWithTrends,
      weakTopics,
      feeLedger,
      payments,
      scheduleRequests,
    })
  } catch (err) {
    console.error('[smart-tracking/overview] GET error:', err)
    return Response.json({ error: 'Failed to load Smart Tracking overview.' }, { status: 500 })
  }
}
