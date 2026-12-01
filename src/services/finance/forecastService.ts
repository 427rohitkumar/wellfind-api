import type { Payload } from 'payload'
import type { AuthUserRecord } from '@/lib/api'
import { extractRelationId } from '@/lib/studentValidation'
import { ServiceError } from '@/services/studentService'
import { toPaise, toRupees } from './money'
import { getFinancialSettings } from './settingsService'

export interface ForecastAssumptions {
  activeStudents: number | null
  avgMonthlyTuitionFee: number | null
  commissionPercent: number | null
  physicalAssessmentVolume: number | null
  onlineAssessmentVolume: number | null
  physicalAssessmentPrice: number | null
  onlineAssessmentPrice: number | null
  physicalTesterSharePercent: number
  onlineTesterSharePercent: number
  operatingExpenses: number | null
  monthlyChurnPercent: number
  monthlyNewStudents: number
  otherEnabledRevenue: number
}

export async function getForecastBaseline(payload: Payload) {
  const settings = await getFinancialSettings(payload)

  const [studentsCount, allocsRes, testsRes, expensesRes] = await Promise.all([
    (payload as any).count({ collection: 'students', where: { status: { equals: 'active' } }, overrideAccess: true }),
    (payload as any).find({
      collection: 'teacher-allocations',
      where: { status: { in: ['accepted', 'active'] } },
      limit: 1000,
      depth: 0,
      overrideAccess: true,
    }),
    (payload as any).find({
      collection: 'enquiry-tests',
      where: { 'payment.status': { equals: 'paid' } },
      limit: 1000,
      depth: 0,
      overrideAccess: true,
    }),
    (payload as any).find({
      collection: 'business-expenses',
      where: { paymentStatus: { not_equals: 'cancelled' } },
      limit: 500,
      depth: 0,
      overrideAccess: true,
    }),
  ])

  const allocs = allocsRes.docs as Record<string, any>[]
  const pricedAllocs = allocs.filter((a) => typeof a.monthlyFee === 'number' && a.monthlyFee > 0)

  let sumFeePaise = 0
  let sumCommPaise = 0
  for (const a of pricedAllocs) {
    const f = toPaise(a.monthlyFee)
    const p = toPaise(a.teacherPayout ?? 0)
    sumFeePaise += f
    sumCommPaise += f - p
  }

  const avgMonthlyTuitionFee = pricedAllocs.length > 0 ? toRupees(Math.round(sumFeePaise / pricedAllocs.length)) : null
  const actualAvgCommissionPercent = sumFeePaise > 0 ? Math.round((sumCommPaise / sumFeePaise) * 10000) / 100 : null

  const tests = testsRes.docs as Record<string, any>[]
  const physicalCount = tests.filter((t) => t.mode === 'physical').length
  const onlineCount = tests.filter((t) => t.mode === 'digital').length

  const expenses = expensesRes.docs as Record<string, any>[]
  const recurringOrMonthlyPaise = expenses
    .filter((e) => e.isRecurring || e.paymentStatus === 'paid')
    .reduce((s, e) => s + Number(e.amountPaise || 0), 0)

  const activeStudents = Number(studentsCount.totalDocs ?? 0)

  const baseline: ForecastAssumptions = {
    activeStudents: activeStudents > 0 ? activeStudents : null,
    avgMonthlyTuitionFee,
    commissionPercent: actualAvgCommissionPercent,
    physicalAssessmentVolume: tests.length > 0 ? physicalCount : null,
    onlineAssessmentVolume: tests.length > 0 ? onlineCount : null,
    physicalAssessmentPrice: settings.physicalAssessmentFee,
    onlineAssessmentPrice: settings.onlineAssessmentFee,
    physicalTesterSharePercent: settings.physicalTesterSharePercent,
    onlineTesterSharePercent: settings.onlineTesterSharePercent,
    operatingExpenses: expenses.length > 0 ? toRupees(recurringOrMonthlyPaise) : null,
    monthlyChurnPercent: 0,
    monthlyNewStudents: 0,
    otherEnabledRevenue: 0,
  }

  return {
    baseline,
    availability: {
      activeStudents: baseline.activeStudents !== null,
      avgMonthlyTuitionFee: baseline.avgMonthlyTuitionFee !== null,
      commissionPercent: baseline.commissionPercent !== null,
      assessmentVolume: tests.length > 0,
      operatingExpenses: expenses.length > 0,
    },
    activeAllocationsCount: allocs.length,
    settings,
  }
}

export function computeProjection(raw: Partial<ForecastAssumptions>, forecastMonths = 1) {
  const students0 = Math.max(0, Number(raw.activeStudents ?? 0))
  const fee = Math.max(0, Number(raw.avgMonthlyTuitionFee ?? 0))
  const commPct = Math.max(0, Math.min(100, Number(raw.commissionPercent ?? 0)))
  const physVol = Math.max(0, Number(raw.physicalAssessmentVolume ?? 0))
  const onlineVol = Math.max(0, Number(raw.onlineAssessmentVolume ?? 0))
  const physPrice = Math.max(0, Number(raw.physicalAssessmentPrice ?? 0))
  const onlinePrice = Math.max(0, Number(raw.onlineAssessmentPrice ?? 0))
  const physTesterPct = Math.max(0, Math.min(100, Number(raw.physicalTesterSharePercent ?? 50)))
  const onlineTesterPct = Math.max(0, Math.min(100, Number(raw.onlineTesterSharePercent ?? 20)))
  const opEx = Math.max(0, Number(raw.operatingExpenses ?? 0))
  const churnPct = Math.max(0, Math.min(100, Number(raw.monthlyChurnPercent ?? 0)))
  const newPerMonth = Math.max(0, Number(raw.monthlyNewStudents ?? 0))
  const otherRev = Math.max(0, Number(raw.otherEnabledRevenue ?? 0))

  const months: Record<string, any>[] = []
  let currentStudents = students0

  for (let m = 1; m <= forecastMonths; m++) {
    if (m > 1) {
      currentStudents = Math.max(0, Math.round(currentStudents * (1 - churnPct / 100) + newPerMonth))
    }
    const tuitionGross = toPaise(currentStudents * fee)
    const wellfindCommission = Math.round((tuitionGross * commPct) / 100)
    const teacherPayout = tuitionGross - wellfindCommission

    const physGross = toPaise(physVol * physPrice)
    const physTesterCost = Math.round((physGross * physTesterPct) / 100)
    const physWellfind = physGross - physTesterCost

    const onlineGross = toPaise(onlineVol * onlinePrice)
    const onlineTesterCost = Math.round((onlineGross * onlineTesterPct) / 100)
    const onlineWellfind = onlineGross - onlineTesterCost

    // Projected Gross Revenue is Wellfind's commission + assessment shares + other enabled revenue
    // so teacher and tester payouts are never subtracted twice.
    const projectedGrossRevenue = wellfindCommission + physWellfind + onlineWellfind + toPaise(otherRev)
    const opExPaise = toPaise(opEx)
    const projectedNetProfit = projectedGrossRevenue - opExPaise

    months.push({
      monthIndex: m,
      activeStudents: currentStudents,
      tuitionRevenue: toRupees(tuitionGross),
      teacherPayout: toRupees(teacherPayout),
      wellfindTuitionCommission: toRupees(wellfindCommission),
      physicalAssessmentGross: toRupees(physGross),
      physicalAssessmentWellfindShare: toRupees(physWellfind),
      onlineAssessmentGross: toRupees(onlineGross),
      onlineAssessmentWellfindShare: toRupees(onlineWellfind),
      projectedGrossRevenue: toRupees(projectedGrossRevenue),
      operatingExpenses: toRupees(opExPaise),
      projectedNetOperatingProfit: toRupees(projectedNetProfit),
    })
  }

  const sum = (k: string) => Math.round(months.reduce((s, r) => s + Number(r[k] || 0), 0) * 100) / 100
  return {
    forecastMonths,
    months,
    totals: {
      tuitionRevenue: sum('tuitionRevenue'),
      teacherPayout: sum('teacherPayout'),
      wellfindTuitionCommission: sum('wellfindTuitionCommission'),
      physicalAssessmentWellfindShare: sum('physicalAssessmentWellfindShare'),
      onlineAssessmentWellfindShare: sum('onlineAssessmentWellfindShare'),
      projectedGrossRevenue: sum('projectedGrossRevenue'),
      operatingExpenses: sum('operatingExpenses'),
      projectedNetOperatingProfit: sum('projectedNetOperatingProfit'),
    },
  }
}

export async function listScenarios(payload: Payload) {
  const res = await (payload as any).find({
    collection: 'financial-scenarios',
    sort: '-createdAt',
    limit: 50,
    depth: 0,
    overrideAccess: true,
  })
  return (res.docs as Record<string, any>[]).map((d) => ({
    id: d.id,
    name: d.name,
    description: d.description ?? null,
    forecastMonths: d.forecastMonths,
    assumptions: d.assumptions,
    projections: d.projections,
    createdById: extractRelationId(d.createdBy),
    createdAt: d.createdAt,
  }))
}

export async function saveScenario(payload: Payload, admin: AuthUserRecord, body: Record<string, unknown>) {
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  if (!name) throw new ServiceError('Scenario name is required.', 400, [{ field: 'name', message: 'Required' }])
  const forecastMonths = Math.max(1, Math.min(60, Number(body.forecastMonths || 1)))
  const assumptions = (body.assumptions && typeof body.assumptions === 'object' ? body.assumptions : {}) as Partial<ForecastAssumptions>
  const projections = computeProjection(assumptions, forecastMonths)

  const created = await (payload as any).create({
    collection: 'financial-scenarios',
    data: {
      name: name.slice(0, 120),
      description: typeof body.description === 'string' ? body.description.trim().slice(0, 500) : undefined,
      forecastMonths,
      assumptions,
      projections,
      createdBy: admin.id,
    },
    overrideAccess: true,
  })
  return created
}

export async function deleteScenario(payload: Payload, id: number) {
  const doc = await (payload as any).findByID({ collection: 'financial-scenarios', id, depth: 0, disableErrors: true, overrideAccess: true })
  if (!doc) throw new ServiceError('Scenario not found.', 404)
  await (payload as any).delete({ collection: 'financial-scenarios', id, overrideAccess: true })
  return { id }
}
