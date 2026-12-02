import { describe, expect, it } from 'vitest'
import { calcCommissionFromFeeAndPayout, calcSplitFromFeeAndPercent, percentOfPaise, toPaise, toRupees } from '@/services/finance/money'
import { calcProrationForMonth, computeAnniversaryCycle, resolvePeriodRange } from '@/services/finance/dates'
import { computeProjection } from '@/services/finance/forecastService'
import { canAccessRequest, canRead, canWrite } from '@/lib/permissions'
import { serializeAllocation } from '@/services/teacherAllocationService'

describe('Business Finance — Monetary & Commission Math', () => {
  it('computes ₹4,500 parent fee - ₹4,000 teacher payout = ₹500 (11.11%) accurately', () => {
    const res = calcCommissionFromFeeAndPayout(toPaise(4500), toPaise(4000))
    expect(res.parentFeePaise).toBe(450_000)
    expect(res.teacherPayoutPaise).toBe(400_000)
    expect(res.commissionPaise).toBe(50_000)
    expect(toRupees(res.commissionPaise)).toBe(500)
    expect(res.commissionPercent).toBe(11.11)
  })

  it.each([5, 10, 15, 20, 25])('validates %d% commission split balances to exact paise', (pct) => {
    const split = calcSplitFromFeeAndPercent(toPaise(4500), pct)
    expect(split.commissionPaise + split.teacherPayoutPaise).toBe(450_000)
    expect(split.commissionPercent).toBe(pct)
  })

  it('computes assessment splits: physical ₹99 (50/50) and online ₹49 (20/80)', () => {
    const physFee = toPaise(99)
    const physTester = percentOfPaise(physFee, 50)
    expect(toRupees(physTester)).toBe(49.5)
    expect(toRupees(physFee - physTester)).toBe(49.5)

    const onlineFee = toPaise(49)
    const onlineTester = percentOfPaise(onlineFee, 20)
    expect(toRupees(onlineTester)).toBe(9.8)
    expect(toRupees(onlineFee - onlineTester)).toBe(39.2)
  })
})

describe('Business Finance — Proration & IST Date Ranges', () => {
  it('prorates mid-month start and mid-month deallocation in Asia/Kolkata', () => {
    const full = calcProrationForMonth('2026-11-01T00:00:00.000Z', null, '2026-11', 'calendar_days')
    expect(full.activeDays).toBe(30)
    expect(full.prorationFactor).toBe(1)

    // Started Nov 16 IST -> 15 active days in 30-day November -> 0.5
    const half = calcProrationForMonth('2026-11-16T00:00:00+05:30', null, '2026-11', 'calendar_days')
    expect(half.activeDays).toBe(15)
    expect(half.prorationFactor).toBe(0.5)

    // Ended Nov 10 IST -> 10 active days
    const ended = calcProrationForMonth('2026-10-01T00:00:00+05:30', '2026-11-10T18:00:00+05:30', '2026-11', 'calendar_days')
    expect(ended.activeDays).toBe(10)
    expect(Math.round(ended.prorationFactor * 30)).toBe(10)
  })

  it('supports anniversary_date (2 Dec -> 2 Jan full month) and calendar_full_carryforward', () => {
    const anniv = calcProrationForMonth('2026-12-02T00:00:00+05:30', null, '2026-12', 'anniversary_date')
    expect(anniv.prorationFactor).toBe(1)

    const cycle = computeAnniversaryCycle('2026-12-02T00:00:00+05:30', '2026-12')
    expect(cycle).toEqual({ billingDay: 2, cycleStartDate: '2026-12-02', nextDueDate: '2027-01-02' })

    // Joined Nov 16 (15 unused days in 30-day Nov) -> Nov full (1.0), Dec credits 15/30 = 0.5
    const m1 = calcProrationForMonth('2026-11-16T00:00:00+05:30', null, '2026-11', 'calendar_full_carryforward')
    const m2 = calcProrationForMonth('2026-11-16T00:00:00+05:30', null, '2026-12', 'calendar_full_carryforward')
    expect(m1.prorationFactor).toBe(1)
    expect(m2.prorationFactor).toBe(0.5)
  })

  it('resolves period ranges and non-overlapping previous comparison window', () => {
    const r = resolvePeriodRange('this_month', undefined, undefined, new Date('2026-12-15T10:00:00+05:30'))
    expect(r.months).toEqual(['2026-12'])
    expect(new Date(r.prevEndIso).getTime()).toBeLessThan(new Date(r.startIso).getTime())
  })
})

describe('Business Finance — Forecast & Calculator', () => {
  it('calculates Wellfind revenue and net profit without double-subtracting teacher or tester payouts', () => {
    const proj = computeProjection(
      {
        activeStudents: 10,
        avgMonthlyTuitionFee: 4500,
        commissionPercent: 20, // Wellfind commission = ₹9,000; teacher payout = ₹36,000
        physicalAssessmentVolume: 10,
        physicalAssessmentPrice: 99,
        physicalTesterSharePercent: 50, // Wellfind share = ₹495
        onlineAssessmentVolume: 10,
        onlineAssessmentPrice: 49,
        onlineTesterSharePercent: 20, // Wellfind share = ₹392
        operatingExpenses: 3000,
      },
      1,
    )
    expect(proj.totals.tuitionRevenue).toBe(45000)
    expect(proj.totals.teacherPayout).toBe(36000)
    expect(proj.totals.wellfindTuitionCommission).toBe(9000)
    expect(proj.totals.physicalAssessmentWellfindShare).toBe(495)
    expect(proj.totals.onlineAssessmentWellfindShare).toBe(392)
    expect(proj.totals.projectedGrossRevenue).toBe(9887)
    expect(proj.totals.projectedNetOperatingProfit).toBe(6887)
  })
})

describe('Business Finance — RBAC & Teacher Commission Isolation', () => {
  it('restricts business_finance strictly to active super_admin', () => {
    const superAdmin = { role: 'super_admin', status: 'active' }
    const financeMgr = { role: 'finance_manager', status: 'active' }
    const teacher = { role: 'teacher', status: 'active' }

    expect(canRead(superAdmin, 'business_finance')).toBe(true)
    expect(canWrite(superAdmin, 'business_finance')).toBe(true)
    expect(canRead(financeMgr, 'business_finance')).toBe(false)
    expect(canRead(teacher, 'business_finance')).toBe(false)

    const req = new Request('http://localhost:3004/api/business-finance/overview', { method: 'GET' })
    expect(canAccessRequest(superAdmin, req)).toBe(true)
    expect(canAccessRequest(financeMgr, req)).toBe(false)
    expect(canAccessRequest(teacher, req)).toBe(false)
  })

  it('strips monthlyFee, commissionPercent, and commissionAmount when hideCommission is enabled for teachers', () => {
    const doc = {
      id: 42,
      student: { id: 7, name: 'Aarav', studentClass: 'Class 8', locality: 'Boring Road', preferredTiming: 'Evening', budgetRange: '₹4,500', subjects: [] },
      teacher: { id: 3, name: 'Priya', primarySubject: 'Maths' },
      subject: 'Maths',
      status: 'active',
      monthlyFee: 4500,
      commissionPercent: 11.11,
      commissionAmount: 500,
      teacherPayout: 4000,
      allocatedBy: 1,
      allocatedAt: '2026-12-01T00:00:00.000Z',
      statusHistory: [],
    }
    const teacherView = serializeAllocation(doc, { hideCommission: true })
    expect(teacherView.teacherPayout).toBe(4000)
    expect(teacherView.monthlyFee).toBeNull()
    expect(teacherView.commissionPercent).toBeNull()
    expect(teacherView.commissionAmount).toBeNull()
    expect(teacherView.student?.budgetRange).toBeNull()

    const adminView = serializeAllocation(doc, { hideCommission: false })
    expect(adminView.monthlyFee).toBe(4500)
    expect(adminView.commissionPercent).toBe(11.11)
    expect(adminView.commissionAmount).toBe(500)
  })
})
