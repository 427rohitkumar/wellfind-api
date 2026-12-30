import { PDFDocument, rgb, StandardFonts } from 'pdf-lib'
import { getPayload } from 'payload'
import config from '@/payload.config'
import {
  annotateTestTrends,
  buildMonthlyReportSummary,
  computeMonthlyFeeLedger,
  computeSyllabusSummary,
  computeWeakTopics,
  istMonthKey,
  requireSmartTrackingActiveAsync,
  verifyDemoRequestAccess,
} from '@/services/smartTrackingService'

export async function GET(
  request: Request,
  context: { params: Promise<{ demoRequestId: string }> },
): Promise<Response> {
  try {
    const { demoRequestId } = await context.params
    const payload = await getPayload({ config })
    const url = new URL(request.url)
    const authHeaders = new Headers(request.headers)
    const qToken = url.searchParams.get('token')?.trim()
    if (!authHeaders.get('authorization') && qToken) {
      authHeaders.set('authorization', `JWT ${qToken}`)
    }
    const { user } = await payload.auth({ headers: authHeaders })
    const access = await verifyDemoRequestAccess(payload, demoRequestId, user)
    if (!access.ok) return Response.json({ error: access.error }, { status: access.status })

    const { demoRequest, teacherProfile, requirement } = access.data
    const gate = await requireSmartTrackingActiveAsync(payload, access.data)
    if (gate) return gate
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

    const pdf = await PDFDocument.create()
    const page = pdf.addPage([595, 842]) // A4
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
    const reg = await pdf.embedFont(StandardFonts.Helvetica)

    const navy = rgb(0.06, 0.11, 0.21)
    const teal = rgb(0.05, 0.58, 0.53)
    const slate = rgb(0.28, 0.33, 0.41)
    const light = rgb(0.95, 0.97, 0.98)

    // Header band
    page.drawRectangle({ x: 0, y: 742, width: 595, height: 100, color: navy })
    page.drawText('WELLFIND ACADEMIC', { x: 40, y: 800, size: 18, font: bold, color: rgb(1, 1, 1) })
    page.drawText('Monthly Smart Tracking Progress Report', { x: 40, y: 778, size: 12, font: reg, color: rgb(0.45, 0.9, 0.85) })
    page.drawText(`Month: ${report.monthKey}`, { x: 455, y: 790, size: 11, font: bold, color: rgb(1, 1, 1) })

    // Identity block
    page.drawRectangle({ x: 40, y: 660, width: 515, height: 64, color: light })
    page.drawText(`Student: ${report.studentName} ${report.studentClass ? `(${report.studentClass})` : ''}`, { x: 54, y: 698, size: 12, font: bold, color: navy })
    page.drawText(`Tutor: ${report.teacherName}  |  Subject: ${report.subject}`, { x: 54, y: 676, size: 10.5, font: reg, color: slate })

    // KPI Cards
    const kpis = [
      { label: 'ATTENDANCE', value: `${report.attendance.percent}%`, sub: `${report.attendance.confirmedClasses}/${report.attendance.expectedClasses} classes` },
      { label: 'SYLLABUS', value: `${report.syllabus.completionPercent}%`, sub: `${report.syllabus.completed}/${report.syllabus.total} chapters` },
      { label: 'TEST AVG', value: report.testAverage !== null ? `${report.testAverage}%` : 'N/A', sub: `${report.testsCount} test(s)` },
      { label: 'FEE STATUS', value: report.fee.status.toUpperCase(), sub: `Rs ${report.fee.totalPaid}/${report.fee.agreedMonthlyFee}` },
    ]
    kpis.forEach((k, i) => {
      const x = 40 + i * 131
      page.drawRectangle({ x, y: 562, width: 122, height: 80, borderColor: teal, borderWidth: 1, color: rgb(1, 1, 1) })
      page.drawText(k.label, { x: x + 12, y: 622, size: 8, font: bold, color: slate })
      page.drawText(k.value, { x: x + 12, y: 594, size: 17, font: bold, color: teal })
      page.drawText(k.sub, { x: x + 12, y: 576, size: 8.5, font: reg, color: slate })
    })

    let y = 528
    const safePdfText = (s: string) => String(s || '').replace(/[^\x20-\x7E]/g, ' ').slice(0, 95)
    const drawSection = (title: string, lines: string[]) => {
      page.drawText(safePdfText(title), { x: 40, y, size: 12, font: bold, color: navy })
      y -= 6
      page.drawLine({ start: { x: 40, y }, end: { x: 555, y }, thickness: 1, color: teal })
      y -= 18
      for (const line of lines) {
        page.drawText(safePdfText(line), { x: 46, y, size: 10, font: reg, color: slate })
        y -= 16
      }
      y -= 12
    }

    drawSection(
      'Topics Covered This Month',
      report.topicsCovered.length ? report.topicsCovered.map(t => `- ${t}`) : ['No completed session topics logged yet.'],
    )
    drawSection(
      'Areas Needing Revision (< 60%)',
      report.weakTopics.length
        ? report.weakTopics.map(w => `- ${w.chapterTitle} (${w.subject}) - ${w.percentage}% [Grade ${w.grade}]`)
        : ['No weak topics flagged this month. Great progress!'],
    )
    drawSection('Tutor Remarks', [report.teacherRemark || 'Keep up consistent daily practice and homework completion.'])

    // Footer
    page.drawText('Generated by Wellfind Academic Smart Tracking - Verified Home Tuition Record', {
      x: 40,
      y: 36,
      size: 8.5,
      font: reg,
      color: slate,
    })

    const bytes = await pdf.save()
    return new Response(Buffer.from(bytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="wellfind-report-${report.monthKey}.pdf"`,
      },
    })
  } catch (err) {
    console.error('[smart-tracking/report/pdf] GET error:', err)
    return Response.json({ error: 'Could not generate PDF report.' }, { status: 500 })
  }
}
