import { describe, expect, it } from 'vitest'
import {
  annotateTestTrends,
  buildMonthlyReportSummary,
  buildWeeklyTimetable,
  computeBillingCycle,
  computeDemoTrialInfo,
  computeGradeAndFlag,
  computeLateStatus,
  computeMonthlyFeeLedger,
  computeSmartTrackingEntitlement,
  computeSyllabusSummary,
  computeWeakTopics,
  countExpectedClassesInMonth,
  haversineMeters,
  isWithinProximity,
  parseSlotStartMinutes,
} from '@/services/smartTrackingService'

describe('Smart Tracking Service (S1–S3)', () => {
  it('ST-01: computes GPS proximity distance and threshold', () => {
    const distSame = haversineMeters(25.6127, 85.1589, 25.6127, 85.1589)
    expect(distSame).toBe(0)
    expect(isWithinProximity(distSame, 300)).toBe(true)

    const distFar = haversineMeters(25.6127, 85.1589, 25.6227, 85.1589)
    expect(distFar).toBeGreaterThan(1000)
    expect(isWithinProximity(distFar, 300)).toBe(false)
    expect(isWithinProximity(null, 300)).toBe(false)
  })

  it('ST-03: detects late arrivals > 15 minutes accurately', () => {
    expect(parseSlotStartMinutes('5:00 PM')).toBe(17 * 60)
    expect(parseSlotStartMinutes('09:30 AM')).toBe(9 * 60 + 30)
    // 17:10 IST = 11:40 UTC (on time)
    expect(computeLateStatus('5:00 PM', new Date('2026-12-28T11:40:00Z')).isLate).toBe(false)
    // 17:20 IST = 11:50 UTC (20 min late)
    const late = computeLateStatus('5:00 PM', new Date('2026-12-28T11:50:00Z'))
    expect(late.isLate).toBe(true)
    expect(late.lateMinutes).toBe(20)
  })

  it('ST-04: builds 7-day smart timetable with 30-min reminders', () => {
    const days = buildWeeklyTimetable(
      'mon_fri',
      '5:00 PM',
      [{ sessionDate: '2026-12-28', status: 'completed' }],
      new Date('2026-12-28T10:00:00Z'),
    )
    expect(days).toHaveLength(7)
    expect(days[0].isToday).toBe(true)
    expect(days[0].status).toBe('completed')
    expect(days[0].reminderMinutesBefore).toBe(30)
    const sat = days.find(d => d.dayLabel === 'Sat')
    expect(sat?.isClassDay).toBe(false)
    expect(sat?.status).toBe('off')
  })

  it('ST-05: computes syllabus progress summary', () => {
    const summary = computeSyllabusSummary([
      { status: 'completed', progressPercent: 100 },
      { status: 'in_progress', progressPercent: 50 },
      { status: 'not_started', progressPercent: 0 },
      { status: 'completed', progressPercent: 100 },
    ])
    expect(summary.total).toBe(4)
    expect(summary.completed).toBe(2)
    expect(summary.inProgress).toBe(1)
    expect(summary.notStarted).toBe(1)
    expect(summary.completionPercent).toBe(63)
  })

  it('ST-06 & ST-07: computes grades, weak topic flag (<60%), and trends', () => {
    expect(computeGradeAndFlag(92, 100)).toEqual({ percentage: 92, grade: 'A+', isWeakTopic: false })
    expect(computeGradeAndFlag(29, 50)).toEqual({ percentage: 58, grade: 'C', isWeakTopic: true })

    const annotated = annotateTestTrends([
      { id: 1, subject: 'Math', chapterTitle: 'Algebra', testDate: '2026-12-10', percentage: 50, grade: 'C' },
      { id: 2, subject: 'Math', chapterTitle: 'Trigo', testDate: '2026-12-20', percentage: 75, grade: 'B+' },
    ])
    expect(annotated[0].trend).toBe('up')
    expect(annotated[0].trendDelta).toBe(25)
    expect(annotated[1].trend).toBe('first')

    const weak = computeWeakTopics(annotated)
    expect(weak).toHaveLength(1)
    expect(weak[0].chapterTitle).toBe('Algebra')
  })

  it('ST-09 & ST-10: computes monthly fee ledger and WhatsApp report text', () => {
    const expected = countExpectedClassesInMonth('2026-12', 'mon_fri')
    expect(expected).toBe(23)

    const ledger = computeMonthlyFeeLedger({
      monthKey: '2026-12',
      agreedMonthlyFee: 4600,
      teachingSchedule: 'mon_fri',
      sessions: [
        { sessionDate: '2026-12-01', status: 'completed', topicCovered: 'Linear Equations' },
        { sessionDate: '2026-12-02', status: 'completed', topicCovered: 'Quadratic Equations' },
      ],
      payments: [{ monthKey: '2026-12', amountPaid: 2000 }],
    })
    expect(ledger.confirmedClasses).toBe(2)
    expect(ledger.perClassValue).toBe(200)
    expect(ledger.totalPaid).toBe(2000)
    expect(ledger.balanceDue).toBe(2600)
    expect(ledger.paymentStatus).toBe('partial')

    const report = buildMonthlyReportSummary({
      monthKey: '2026-12',
      studentName: 'Aarav',
      studentClass: 'Class 8',
      teacherName: 'Priya',
      subject: 'Maths',
      ledger,
      syllabus: computeSyllabusSummary([{ status: 'completed' }]),
      tests: [{ testDate: '2026-12-15', percentage: 82 }],
      weakTopics: [],
      sessions: [{ sessionDate: '2026-12-01', status: 'completed', topicCovered: 'Linear Equations', teacherRemarks: 'Very attentive' }],
    })
    expect(report.testAverage).toBe(82)
    expect(report.shareText).toContain('Wellfind Academic')
    expect(report.shareText).toContain('Aarav')
    expect(report.shareText).toContain('2/23 classes')
  })

  it('ST-17: computes per-student Smart Tracking entitlement & pause override', () => {
    // Default Basic student
    const basic = computeSmartTrackingEntitlement({}, { saasOptIn: false })
    expect(basic.enabled).toBe(false)
    expect(basic.status).toBe('normal_study')
    expect(basic.monthlyAddonFee).toBe(200)
    expect(basic.source).toBe('normal_study')

    // Explicitly active per student
    const active = computeSmartTrackingEntitlement(
      { smartTrackingEnabled: true, smartTrackingStatus: 'active', smartTrackingFee: 200 },
      { saasOptIn: false },
    )
    expect(active.enabled).toBe(true)
    expect(active.source).toBe('student')

    // Explicit smart mode on student with teacher global opt-in enabled
    const optedIn = computeSmartTrackingEntitlement({ trackingMode: 'smart' }, { saasOptIn: true, saasAddonFee: 200 })
    expect(optedIn.enabled).toBe(true)
    expect(optedIn.source).toBe('student')

    // Explicit per-student pause overrides teacher opt-in
    const paused = computeSmartTrackingEntitlement(
      { smartTrackingStatus: 'paused', smartTrackingEnabled: false },
      { saasOptIn: true },
    )
    expect(paused.enabled).toBe(false)
    expect(paused.status).toBe('paused')
  })

  it('Owner rule: billing cycle anchors on classStartedAt & requires advance online Wellfind payment', () => {
    const cycle = computeBillingCycle('2026-12-29T10:00:00Z', new Date('2026-12-29T12:00:00Z'))
    expect(cycle.isAnchored).toBe(true)
    expect(cycle.cycleStartDate).toBe('2026-12-29')
    expect(cycle.cycleEndDate).toBe('2027-01-28')
    expect(cycle.nextDueDate).toBe('2027-01-29')

    // Month-end overflow clamp (Jan 31 -> Feb 28)
    const jan31 = computeBillingCycle('2027-01-31T08:00:00Z', new Date('2027-02-10T08:00:00Z'))
    expect(jan31.cycleStartDate).toBe('2027-01-31')
    expect(jan31.nextDueDate).toBe('2027-02-28')

    // Unpaid online cycle stays in normal_study until Smart Tracking is paid/activated
    const unpaid = computeSmartTrackingEntitlement(
      { classStartedAt: '2026-12-29T00:00:00Z', agreedMonthlyFee: 3700 },
      { saasOptIn: true },
      [],
      new Date('2026-12-29T12:00:00Z'),
    )
    expect(unpaid.enabled).toBe(false)
    expect(unpaid.status).toBe('normal_study')
    expect(unpaid.finalMonthlyFee).toBe(3700)

    // Cash payment does NOT unlock advance online tracking
    const cashOnly = computeSmartTrackingEntitlement(
      { classStartedAt: '2026-12-29T00:00:00Z', agreedMonthlyFee: 3700 },
      { saasOptIn: true },
      [{ status: 'paid', paymentMethod: 'cash', monthKey: '2026-12' }],
      new Date('2026-12-29T12:00:00Z'),
    )
    expect(cashOnly.enabled).toBe(false)

    // Paid online Wellfind advance payment unlocks it for this cycle (in smart mode)
    const paidOnline = computeSmartTrackingEntitlement(
      { classStartedAt: '2026-12-29T00:00:00Z', agreedMonthlyFee: 3700, trackingMode: 'smart' },
      { saasOptIn: true },
      [{ status: 'paid', paymentMethod: 'online', monthKey: '2026-12', paidAt: '2026-12-29T09:00:00Z' }],
      new Date('2026-12-29T12:00:00Z'),
    )
    expect(paidOnline.enabled).toBe(true)
    expect(paidOnline.status).toBe('active')
    expect(paidOnline.source).toBe('advance_payment')
  })

  it('Owner rule: default 2-day free demo unlocks Smart Tracking only in smart mode', () => {
    // Explicit smart mode + Day 1 of 2-day default demo -> unlocked free!
    const day1 = computeSmartTrackingEntitlement(
      { confirmedAt: '2026-12-29T06:00:00Z', agreedMonthlyFee: 3500, trackingMode: 'smart' },
      { saasOptIn: true },
      [],
      new Date('2026-12-29T12:00:00Z'),
    )
    expect(day1.enabled).toBe(true)
    expect(day1.status).toBe('demo_trial')
    expect(day1.demoTrial.demoDays).toBe(2)
    expect(day1.demoTrial.daysElapsed).toBe(1)
    expect(day1.demoTrial.daysRemaining).toBe(2)

    // Day 3 (after 2-day demo ends) -> payment required!
    const day3 = computeSmartTrackingEntitlement(
      { confirmedAt: '2026-12-29T06:00:00Z', agreedMonthlyFee: 3500, trackingMode: 'smart' },
      { saasOptIn: true },
      [],
      new Date('2026-12-31T12:00:00Z'),
    )
    expect(day3.enabled).toBe(false)
    expect(day3.status).toBe('payment_required')

    // Teacher adjusts demo to 3 days -> Day 3 is still inside free demo!
    const custom3 = computeDemoTrialInfo(
      { confirmedAt: '2026-12-29T06:00:00Z', demoDays: 3 },
      new Date('2026-12-31T12:00:00Z'),
    )
    expect(custom3.isInDemo).toBe(true)
    expect(custom3.demoDays).toBe(3)
    expect(custom3.daysElapsed).toBe(3)
    expect(custom3.demoEndDate).toBe('2027-01-01')
  })
})
