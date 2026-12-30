import { getPayload } from 'payload'
import config from '@/payload.config'
import {
  annotateTestTrends,
  buildMonthlyReportSummary,
  computeMonthlyFeeLedger,
  computeSyllabusSummary,
  computeWeakTopics,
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

    const { demoRequest, teacherProfile, requirement } = access.data
    const url = new URL(request.url)
    const monthKey = url.searchParams.get('month')?.match(/^\d{4}-\d{2}$/)
      ? String(url.searchParams.get('month'))
      : istMonthKey()
    const drId = Number(demoRequest.id)

    const [sessionsRes, syllabusRes, testsRes, paymentsRes] = await Promise.all([
      (payload as any).find({ collection: 'tuition-daily-sessions', where: { demoRequest: { equals: drId } }, sort: '-sessionDate', limit: 200, depth: 0, overrideAccess: true }),
      (payload as any).find({ collection: 'tuition-syllabus-items', where: { demoRequest: { equals: drId } }, limit: 200, depth: 0, overrideAccess: true }),
      (payload as any).find({ collection: 'tuition-tests', where: { demoRequest: { equals: drId } }, sort: '-testDate', limit: 100, depth: 0, overrideAccess: true }),
      (payload as any).find({ collection: 'tuition-fee-payments', where: { demoRequest: { equals: drId } }, limit: 60, depth: 0, overrideAccess: true }),
    ])

    const sessions = sessionsRes.docs ?? []
    const tests = annotateTestTrends(testsRes.docs ?? [])
    const syllabus = computeSyllabusSummary(syllabusRes.docs ?? [])
    const weakTopics = computeWeakTopics(tests)
    const ledger = computeMonthlyFeeLedger({
      monthKey,
      sessions,
      payments: paymentsRes.docs ?? [],
      agreedMonthlyFee: Number(demoRequest.agreedMonthlyFee) || 0,
      teachingSchedule: teacherProfile?.teachingSchedule || 'mon_fri',
    })

    const parentUser = typeof demoRequest.parentUser === 'object' && demoRequest.parentUser ? demoRequest.parentUser : null
    const report = buildMonthlyReportSummary({
      monthKey,
      studentName: requirement?.name || parentUser?.fullName || parentUser?.name || 'Student',
      studentClass: requirement?.studentClass || '',
      teacherName: teacherProfile?.fullName || teacherProfile?.name || 'Tutor',
      subject: teacherProfile?.primarySubject || 'All Subjects',
      ledger,
      syllabus,
      tests,
      weakTopics,
      sessions,
    })

    return Response.json({ report })
  } catch (err) {
    console.error('[smart-tracking/report] GET error:', err)
    return Response.json({ error: 'Could not generate report.' }, { status: 500 })
  }
}
