import type { Payload } from 'payload'
import type { AuthUserRecord } from '@/lib/api'
import { extractRelationId } from '@/lib/studentValidation'
import { ServiceError } from '@/services/studentService'
import { currentMonthIST, resolvePeriodRange, toIstMonthKey } from './dates'
import { serializeTransaction, syncExistingOperationalDataToLedger } from './ledgerService'
import { calcPctChange, toPaise, toRupees } from './money'
import { getFinancialSettings, writeFinancialAuditLog } from './settingsService'
import { generateMonthlyCommissionRecords } from './commissionEngine'
import { getTestRecordSets, isTestPayment, isTestTransaction } from './testRecordFilter'

function inWindow(iso: string | null | undefined, startIso: string, endIso: string): boolean {
  if (!iso) return false
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return false
  return t >= new Date(startIso).getTime() && t <= new Date(endIso).getTime()
}

interface PeriodMetrics {
  grossRevenuePaise: number
  commissionRevenuePaise: number
  physicalAssessmentRevenuePaise: number
  onlineAssessmentRevenuePaise: number
  assessmentRevenuePaise: number
  registrationRevenuePaise: number
  heldRegistrationDepositsPaise: number
  courseRevenuePaise: number
  advertisingRevenuePaise: number
  otherRevenuePaise: number
  directCostPaise: number
  testerPayoutCostPaise: number
  operatingExpensePaise: number
  grossProfitPaise: number
  netOperatingProfitPaise: number
  cashInflowPaise: number
  cashOutflowPaise: number
  netCashFlowPaise: number
  paidAssessmentsCount: number
}

function emptyMetrics(): PeriodMetrics {
  return {
    grossRevenuePaise: 0,
    commissionRevenuePaise: 0,
    physicalAssessmentRevenuePaise: 0,
    onlineAssessmentRevenuePaise: 0,
    assessmentRevenuePaise: 0,
    registrationRevenuePaise: 0,
    heldRegistrationDepositsPaise: 0,
    courseRevenuePaise: 0,
    advertisingRevenuePaise: 0,
    otherRevenuePaise: 0,
    directCostPaise: 0,
    testerPayoutCostPaise: 0,
    operatingExpensePaise: 0,
    grossProfitPaise: 0,
    netOperatingProfitPaise: 0,
    cashInflowPaise: 0,
    cashOutflowPaise: 0,
    netCashFlowPaise: 0,
    paidAssessmentsCount: 0,
  }
}

function accumulateMetrics(
  txns: Record<string, any>[],
  expenses: Record<string, any>[],
  commissionRecords: Record<string, any>[],
  startIso: string,
  endIso: string,
  recognitionPolicy: 'accrual_on_active' | 'cash_on_collection',
  earnedRegistrationPaymentIds?: Set<number>,
): PeriodMetrics {
  const m = emptyMetrics()

  // 1. Commission revenue from MonthlyCommissionRecords in period months or settled ledger
  for (const r of commissionRecords) {
    const recDate = `${r.periodMonth}-01T00:00:00.000Z`
    if (!inWindow(recDate, startIso, endIso)) continue
    if (r.commissionStatus === 'reversed' || r.commissionStatus === 'waived') continue

    if (recognitionPolicy === 'accrual_on_active') {
      m.commissionRevenuePaise += Number(r.commissionPaise || 0)
    } else if (r.tuitionCollectionStatus === 'collected' || r.tuitionCollectionStatus === 'partial') {
      const ratio =
        Number(r.parentFeePaise) > 0
          ? Math.min(1, Number(r.collectedAmountPaise || 0) / Number(r.parentFeePaise))
          : 0
      m.commissionRevenuePaise += Math.round(Number(r.commissionPaise || 0) * ratio)
    }
  }

  // 2. Ledger transactions for assessments, registration, payouts, cash flows, and reversals
  for (const t of txns) {
    if (!inWindow(t.transactionDate, startIso, endIso)) continue
    const status = t.paymentStatus
    const gross = Number(t.grossAmountPaise || 0)
    const direct = Number(t.directCostPaise || 0)
    const net = Number(t.netAmountPaise || 0)

    if (t.transactionType === 'physical_assessment_collection' && (status === 'settled' || status === 'refunded')) {
      m.physicalAssessmentRevenuePaise += gross
      m.testerPayoutCostPaise += direct
      if (status === 'settled') m.paidAssessmentsCount += 1
      if (status === 'settled') m.cashInflowPaise += gross
    } else if (t.transactionType === 'online_assessment_collection' && (status === 'settled' || status === 'refunded')) {
      m.onlineAssessmentRevenuePaise += gross
      m.testerPayoutCostPaise += direct
      if (status === 'settled') m.paidAssessmentsCount += 1
      if (status === 'settled') m.cashInflowPaise += gross
    } else if (t.transactionType === 'teacher_registration_fee' && status === 'settled') {
      const payId = extractRelationId(t.paymentId)
      // Payout-deducted registration fees (paymentId === null) are already realized from a live payout
      const isEarned = !earnedRegistrationPaymentIds || payId === null || earnedRegistrationPaymentIds.has(Number(payId))
      if (isEarned) {
        m.registrationRevenuePaise += gross
      } else {
        m.heldRegistrationDepositsPaise += gross
      }
      m.cashInflowPaise += gross
    } else if (t.transactionType === 'course_revenue' && status === 'settled') {
      m.courseRevenuePaise += gross
      m.cashInflowPaise += gross
    } else if (t.transactionType === 'advertising_revenue' && status === 'settled') {
      m.advertisingRevenuePaise += gross
      m.cashInflowPaise += gross
    } else if (t.transactionType === 'other_income' && status === 'settled') {
      m.otherRevenuePaise += gross
      m.cashInflowPaise += gross
    } else if (t.transactionType === 'tuition_collection' && status === 'settled') {
      m.cashInflowPaise += gross
    } else if (t.transactionType === 'teacher_commission' && status === 'settled') {
      m.cashInflowPaise += gross
    } else if (t.transactionType === 'teacher_payout' && status === 'settled') {
      m.cashOutflowPaise += Math.abs(gross)
    } else if (t.transactionType === 'tester_payout' && status === 'settled') {
      m.cashOutflowPaise += Math.abs(gross)
    } else if ((t.transactionType === 'refund' || t.transactionType === 'reversal') && (status === 'refunded' || status === 'reversed')) {
      if (t.sourceModule === 'assessments') {
        m.physicalAssessmentRevenuePaise += gross // negative on reversal
      }
      m.cashOutflowPaise += Math.abs(gross)
    }
  }

  // 3. Operating expenses (all non-cancelled expenses in window; cash outflow only when paid)
  for (const e of expenses) {
    if (e.paymentStatus === 'cancelled') continue
    const dt = e.paymentDate || e.dueDate || e.createdAt
    if (!inWindow(dt, startIso, endIso)) continue
    const amt = Number(e.amountPaise || 0)
    m.operatingExpensePaise += amt
    if (e.paymentStatus === 'paid') {
      m.cashOutflowPaise += amt
    }
  }

  m.assessmentRevenuePaise = Math.max(0, m.physicalAssessmentRevenuePaise + m.onlineAssessmentRevenuePaise)
  m.grossRevenuePaise =
    m.commissionRevenuePaise +
    m.assessmentRevenuePaise +
    m.registrationRevenuePaise +
    m.courseRevenuePaise +
    m.advertisingRevenuePaise +
    m.otherRevenuePaise

  // Direct costs exclude teacher payout because commissionRevenue already equals Parent Fee - Teacher Payout
  m.directCostPaise = m.testerPayoutCostPaise
  m.grossProfitPaise = m.grossRevenuePaise - m.directCostPaise
  m.netOperatingProfitPaise = m.grossProfitPaise - m.operatingExpensePaise
  m.netCashFlowPaise = m.cashInflowPaise - m.cashOutflowPaise
  return m
}

export async function getOverviewDashboard(payload: Payload, sp: URLSearchParams) {
  const settings = await getFinancialSettings(payload)
  const range = resolvePeriodRange(sp.get('period') || settings.defaultReportingPeriod, sp.get('from'), sp.get('to'))
  const includeTest = sp.get('includeTest') === 'true'

  // Sync operational data and ensure current month commission records exist
  await syncExistingOperationalDataToLedger(payload)
  await generateMonthlyCommissionRecords(payload, currentMonthIST()).catch(() => undefined)

  const [txnsRes, expRes, commRes, allocRes, allAllocRes, regPayRes, waivedEnqRes, studentsRes, teachersRes, testsRes, accountsRes, testSets] = await Promise.all([
    (payload as any).find({
      collection: 'financial-transactions',
      where: includeTest ? {} : { isTestMode: { equals: false } },
      sort: '-transactionDate',
      limit: 5000,
      depth: 1,
      overrideAccess: true,
    }),
    (payload as any).find({ collection: 'business-expenses', limit: 3000, depth: 0, overrideAccess: true }),
    (payload as any).find({ collection: 'monthly-commission-records', limit: 3000, depth: 0, overrideAccess: true }),
    (payload as any).find({
      collection: 'teacher-allocations',
      where: { status: { in: ['accepted', 'active'] } },
      limit: 1000,
      depth: 0,
      overrideAccess: true,
    }),
    (payload as any).find({
      collection: 'teacher-allocations',
      where: { status: { in: ['accepted', 'active', 'paused', 'completed'] } },
      limit: 2000,
      depth: 0,
      overrideAccess: true,
    }),
    (payload as any).find({
      collection: 'payments',
      where: {
        and: [
          { category: { equals: 'teacher_registration' } },
          { status: { equals: 'paid' } },
          ...(includeTest ? [] : [{ mode: { not_equals: 'test' } }]),
        ],
      },
      sort: '-paidAt',
      limit: 2000,
      depth: 1,
      overrideAccess: true,
    }),
    (payload as any).find({
      collection: 'teacher-enquiries',
      where: {
        and: [
          { applicationStatus: { equals: 'approved' } },
          { 'registrationFee.status': { equals: 'waived' } },
          ...(includeTest ? [] : [{ isTestRecord: { not_equals: true } }]),
        ],
      },
      sort: '-createdAt',
      limit: 2000,
      depth: 0,
      overrideAccess: true,
    }),
    (payload as any).count({
      collection: 'students',
      where: includeTest
        ? { status: { equals: 'active' } }
        : { and: [{ status: { equals: 'active' } }, { isTestRecord: { not_equals: true } }] },
      overrideAccess: true,
    }),
    (payload as any).count({
      collection: 'teacher-profiles',
      where: includeTest
        ? { approvalStatus: { equals: 'approved' } }
        : { and: [{ approvalStatus: { equals: 'approved' } }, { isTestRecord: { not_equals: true } }] },
      overrideAccess: true,
    }),
    (payload as any).find({ collection: 'enquiry-tests', limit: 2000, depth: 0, overrideAccess: true }),
    (payload as any).find({ collection: 'financial-accounts', limit: 50, depth: 0, overrideAccess: true }),
    getTestRecordSets(payload),
  ])

  const txns = (txnsRes.docs as Record<string, any>[]).filter((t) => includeTest || !isTestTransaction(t, testSets))
  const expenses = expRes.docs as Record<string, any>[]
  const commRecords = (commRes.docs as Record<string, any>[]).filter(
    (c) => includeTest || !testSets.testAllocationIds.has(Number(extractRelationId(c.allocation) || 0)),
  )
  const activeAllocs = (allocRes.docs as Record<string, any>[]).filter(
    (a) => includeTest || !testSets.testAllocationIds.has(Number(a.id)),
  )
  const allConfirmedAllocs = (allAllocRes.docs as Record<string, any>[]).filter(
    (a) => includeTest || !testSets.testAllocationIds.has(Number(a.id)),
  )
  const regPayments = (regPayRes.docs as Record<string, any>[]).filter((p) => includeTest || !isTestPayment(p, testSets))
  const waivedEnquiries = (waivedEnqRes.docs as Record<string, any>[]).filter(
    (e) => includeTest || !e.isTestRecord,
  )
  const tests = (testsRes.docs as Record<string, any>[]).filter(
    (t) =>
      includeTest ||
      (t.payment?.gatewayMode !== 'test' &&
        !testSets.testStudentEnquiryIds.has(Number(extractRelationId(t.studentEnquiry) || 0))),
  )
  const accounts = accountsRes.docs as Record<string, any>[]

  // Only teachers who have received at least one confirmed/live student allocation
  // convert their ₹1,000 registration deposit into 100% earned Wellfind revenue.
  // Unallocated teachers' deposits remain Refund-Protected (6-month guarantee).
  const allocatedTeacherIds = new Set<number>()
  for (const a of allConfirmedAllocs) {
    const tid = extractRelationId(a.teacher)
    if (tid) allocatedTeacherIds.add(Number(tid))
  }

  const earnedRegistrationPaymentIds = new Set<number>()
  let earnedRegAllTimePaise = 0
  let heldRegAllTimePaise = 0
  let refundEligiblePaise = 0
  let earnedRegCount = 0
  let refundEligibleCount = 0
  const heldDepositsList: {
    paymentId: number
    teacherName: string
    email: string
    paidAt: string
    amount: number
    guaranteeDeadline: string
    daysRemaining: number
    status: 'Refund-Guarded' | 'Refund Eligible'
    isTestMode: boolean
  }[] = []

  const nowMs = Date.now()
  const GUARANTEE_DAYS = 180
  for (const p of regPayments) {
    const enq = typeof p.teacherEnquiry === 'object' ? p.teacherEnquiry : null
    const teacherProfileId = extractRelationId(enq?.teacherProfile)
    const amtPaise = toPaise(Number(p.amount || 0))
    if (teacherProfileId && allocatedTeacherIds.has(Number(teacherProfileId))) {
      earnedRegistrationPaymentIds.add(Number(p.id))
      earnedRegAllTimePaise += amtPaise
      earnedRegCount += 1
    } else {
      heldRegAllTimePaise += amtPaise
      const paidIso = String(p.paidAt || p.createdAt)
      const paidMs = new Date(paidIso).getTime()
      const deadlineMs = paidMs + GUARANTEE_DAYS * 86_400_000
      const daysRemaining = Math.max(0, Math.ceil((deadlineMs - nowMs) / 86_400_000))
      const isRefundEligible = daysRemaining === 0
      if (isRefundEligible) {
        refundEligiblePaise += amtPaise
        refundEligibleCount += 1
      }
      heldDepositsList.push({
        paymentId: Number(p.id),
        teacherName: String(enq?.fullName || p.payerName || 'Teacher'),
        email: String(enq?.email || p.payerEmail || ''),
        paidAt: paidIso,
        amount: Number(p.amount || 0),
        guaranteeDeadline: new Date(deadlineMs).toISOString(),
        daysRemaining,
        status: isRefundEligible ? 'Refund Eligible' : 'Refund-Guarded',
        isTestMode: p.mode === 'test',
      })
    }
  }

  // Include registration fees realized via 1st tuition payout deduction (paymentId === null)
  for (const t of txns) {
    if (
      t.transactionType === 'teacher_registration_fee' &&
      t.paymentStatus === 'settled' &&
      extractRelationId(t.paymentId) === null
    ) {
      earnedRegAllTimePaise += Number(t.grossAmountPaise || 0)
      earnedRegCount += 1
    }
  }

  // Deferred registration receivables: approved teachers whose upfront ₹1,000 fee was skipped
  // and will be deducted from their 1st tuition payout (excluded from Gross Revenue until deducted)
  let deferredPendingPaise = 0
  let deferredPendingCount = 0
  let deferredAwaitingAllocCount = 0
  let deferredCollectedPaise = 0
  let deferredCollectedCount = 0
  const deferredItems: {
    enquiryId: number
    teacherName: string
    email: string
    approvedAt: string
    amount: number
    status: 'Awaiting 1st Payout' | 'Awaiting Allocation'
    isTestMode: boolean
  }[] = []

  for (const e of waivedEnquiries) {
    const fee = (e.registrationFee || {}) as Record<string, any>
    const totalFee = typeof fee.amount === 'number' ? fee.amount : 1000
    const deducted = typeof fee.deductedAmount === 'number' ? fee.deductedAmount : 0
    const recoveryMode = fee.recoveryMode || 'deduct_from_first_payout'
    if (deducted > 0) {
      deferredCollectedPaise += toPaise(deducted)
      deferredCollectedCount += 1
    }
    const remaining = recoveryMode === 'none' && !fee.isTestModePayment ? 0 : Math.max(0, totalFee - deducted)
    if (remaining > 0) {
      deferredPendingPaise += toPaise(remaining)
      deferredPendingCount += 1
      const teacherProfileId = extractRelationId(e.teacherProfile)
      const isAllocated = Boolean(teacherProfileId && allocatedTeacherIds.has(Number(teacherProfileId)))
      if (!isAllocated) deferredAwaitingAllocCount += 1
      deferredItems.push({
        enquiryId: Number(e.id),
        teacherName: String(e.fullName || 'Teacher'),
        email: String(e.email || ''),
        approvedAt: String(e.reviewedAt || e.updatedAt || e.createdAt),
        amount: remaining,
        status: isAllocated ? 'Awaiting 1st Payout' : 'Awaiting Allocation',
        isTestMode: Boolean(e.isTestRecord),
      })
    }
  }

  const cur = accumulateMetrics(txns, expenses, commRecords, range.startIso, range.endIso, settings.revenueRecognitionPolicy, earnedRegistrationPaymentIds)
  const prev = accumulateMetrics(txns, expenses, commRecords, range.prevStartIso, range.prevEndIso, settings.revenueRecognitionPolicy, earnedRegistrationPaymentIds)

  // Outstanding receivables & payables (current point-in-time position)
  let outstandingReceivablesPaise = 0
  let outstandingTeacherPayablesPaise = 0
  let actualCommissionCollectedPaise = 0
  let pendingCommissionReceivablesPaise = 0

  for (const r of commRecords) {
    if (r.tuitionCollectionStatus === 'pending' || r.tuitionCollectionStatus === 'direct_to_teacher' || r.tuitionCollectionStatus === 'partial') {
      const remComm = Math.max(0, Number(r.commissionPaise || 0) - Math.min(Number(r.commissionPaise || 0), Number(r.collectedAmountPaise || 0)))
      outstandingReceivablesPaise += remComm
      pendingCommissionReceivablesPaise += remComm
    } else if (r.tuitionCollectionStatus === 'collected') {
      actualCommissionCollectedPaise += Number(r.commissionPaise || 0)
    }
    if (r.payoutStatus !== 'paid' && r.payoutStatus !== 'cancelled') {
      outstandingTeacherPayablesPaise += Math.max(0, Number(r.teacherPayablePaise || 0) - Number(r.paidAmountPaise || 0))
    }
  }

  let pendingTesterPayablesPaise = 0
  for (const t of tests) {
    if (t.payment?.status === 'pending' && t.status !== 'cancelled') {
      outstandingReceivablesPaise += toPaise(t.fee)
    }
    if (t.payment?.status === 'paid' && t.testerPayoutStatus !== 'paid' && t.testerPayoutStatus !== 'cancelled') {
      const pct = typeof t.testerSharePercent === 'number'
        ? t.testerSharePercent
        : t.mode === 'physical'
          ? settings.physicalTesterSharePercent
          : settings.onlineTesterSharePercent
      pendingTesterPayablesPaise += typeof t.testerPayoutPaise === 'number' ? t.testerPayoutPaise : Math.round((toPaise(t.fee) * pct) / 100)
    }
  }

  let pendingExpensePayablesPaise = 0
  let fixedMonthlyExpensesPaise = 0
  let variableMonthlyExpensesPaise = 0
  for (const e of expenses) {
    if (e.paymentStatus === 'cancelled') continue
    const amt = Number(e.amountPaise || 0)
    if (e.paymentStatus !== 'paid') pendingExpensePayablesPaise += amt
    if (inWindow(e.paymentDate || e.dueDate || e.createdAt, range.startIso, range.endIso)) {
      if (e.isRecurring) fixedMonthlyExpensesPaise += amt
      else variableMonthlyExpensesPaise += amt
    }
  }

  const outstandingPayablesPaise = outstandingTeacherPayablesPaise + pendingTesterPayablesPaise + pendingExpensePayablesPaise

  // Monthly Revenue vs Expense trend (last 6 months)
  const monthlyTrend: { month: string; revenue: number; expense: number; profit: number }[] = []
  const now = new Date()
  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1))
    const ym = d.toISOString().slice(0, 7)
    const mRange = resolvePeriodRange('custom', `${ym}-01`, `${ym}-${new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()}`)
    const mm = accumulateMetrics(txns, expenses, commRecords, mRange.startIso, mRange.endIso, settings.revenueRecognitionPolicy, earnedRegistrationPaymentIds)
    monthlyTrend.push({
      month: ym,
      revenue: toRupees(mm.grossRevenuePaise),
      expense: toRupees(mm.operatingExpensePaise + mm.directCostPaise),
      profit: toRupees(mm.netOperatingProfitPaise),
    })
  }

  // Expense category breakdown for current period
  const expByCatMap = new Map<string, number>()
  for (const e of expenses) {
    if (e.paymentStatus === 'cancelled') continue
    if (!inWindow(e.paymentDate || e.dueDate || e.createdAt, range.startIso, range.endIso)) continue
    expByCatMap.set(e.category, (expByCatMap.get(e.category) ?? 0) + Number(e.amountPaise || 0))
  }

  // Live monthly allocation run-rate
  let totalMonthlyTuitionPaise = 0
  let totalMonthlyTeacherPayoutPaise = 0
  let estimatedMonthlyCommissionPaise = 0
  for (const a of activeAllocs) {
    if (typeof a.monthlyFee === 'number') {
      const feeP = toPaise(a.monthlyFee)
      const payP = toPaise(a.teacherPayout ?? 0)
      totalMonthlyTuitionPaise += feeP
      totalMonthlyTeacherPayoutPaise += payP
      estimatedMonthlyCommissionPaise += feeP - payP
    }
  }

  const bankAccounts = accounts.filter((a) => a.subType === 'bank' || a.subType === 'cash')
  const openingCashPaise = bankAccounts.reduce((s, a) => s + Number(a.openingBalancePaise || 0), 0)
  const cashConfigured = bankAccounts.length > 0

  const kpi = (label: string, currentPaise: number, previousPaise: number, context: string) => ({
    label,
    amount: toRupees(currentPaise),
    previousAmount: toRupees(previousPaise),
    changePercent: calcPctChange(currentPaise, previousPaise),
    context,
  })

  return {
    period: range,
    kpis: {
      totalGrossRevenue: kpi('Total Gross Revenue', cur.grossRevenuePaise, prev.grossRevenuePaise, 'Earned business revenue only'),
      teacherCommissionRevenue: kpi('Teacher Commission Revenue', cur.commissionRevenuePaise, prev.commissionRevenuePaise, 'Wellfind margin from tuitions'),
      registrationRevenue: kpi('Earned Registration Revenue', cur.registrationRevenuePaise, prev.registrationRevenuePaise, 'Allocated teachers only'),
      heldRegistrationDeposits: {
        label: 'Held Registration Deposits',
        amount: toRupees(heldRegAllTimePaise),
        previousAmount: null,
        changePercent: null,
        context: `${heldDepositsList.length} unallocated · 6-mo refund guarded`,
      },
      assessmentRevenue: kpi('Assessment Revenue', cur.assessmentRevenuePaise, prev.assessmentRevenuePaise, `${cur.paidAssessmentsCount} paid assessments`),
      totalExpenses: kpi('Total Expenses', cur.operatingExpensePaise + cur.directCostPaise, prev.operatingExpensePaise + prev.directCostPaise, 'Direct + operating expenses'),
      grossProfit: kpi('Gross Profit', cur.grossProfitPaise, prev.grossProfitPaise, 'Gross revenue − direct costs'),
      netOperatingProfit: kpi('Net Operating Profit / Loss', cur.netOperatingProfitPaise, prev.netOperatingProfitPaise, 'Gross profit − operating expenses'),
      outstandingReceivables: {
        label: 'Outstanding Receivables',
        amount: toRupees(outstandingReceivablesPaise),
        previousAmount: null,
        changePercent: null,
        context: 'Pending commission & test fees',
      },
      outstandingPayables: {
        label: 'Outstanding Payables',
        amount: toRupees(outstandingPayablesPaise),
        previousAmount: null,
        changePercent: null,
        context: 'Teachers, testers & unpaid bills',
      },
    },
    cashFlow: {
      inflows: toRupees(cur.cashInflowPaise),
      outflows: toRupees(cur.cashOutflowPaise),
      netCashFlow: toRupees(cur.netCashFlowPaise),
      cashConfigured,
      currentCashBalance: cashConfigured ? toRupees(openingCashPaise + cur.netCashFlowPaise) : null,
    },
    revenueSources: [
      { key: 'teacher_commission', label: 'Teacher Matching Commission', amount: toRupees(cur.commissionRevenuePaise) },
      { key: 'physical_assessment', label: 'Physical Assessment', amount: toRupees(cur.physicalAssessmentRevenuePaise) },
      { key: 'online_assessment', label: 'Online Assessment', amount: toRupees(cur.onlineAssessmentRevenuePaise) },
      { key: 'teacher_registration', label: 'Teacher Registration', amount: toRupees(cur.registrationRevenuePaise) },
      { key: 'online_courses', label: 'Online Courses', amount: toRupees(cur.courseRevenuePaise), inactive: !settings.futureRevenueSources.onlineCoursesEnabled },
      { key: 'advertising', label: 'Advertising / AdSense', amount: toRupees(cur.advertisingRevenuePaise), inactive: !settings.futureRevenueSources.googleAdsenseEnabled },
    ],
    expenseBreakdown: [...expByCatMap.entries()].map(([category, paise]) => ({ category, amount: toRupees(paise) })),
    monthlyTrend,
    registrationEscrow: {
      earnedAmount: toRupees(earnedRegAllTimePaise),
      earnedCount: earnedRegCount,
      heldAmount: toRupees(heldRegAllTimePaise),
      heldCount: heldDepositsList.length,
      refundEligibleAmount: toRupees(refundEligiblePaise),
      refundEligibleCount,
      items: heldDepositsList,
    },
    deferredRegistrationReceivables: {
      pendingAmount: toRupees(deferredPendingPaise),
      pendingCount: deferredPendingCount,
      awaitingAllocationCount: deferredAwaitingAllocCount,
      collectedAmount: toRupees(deferredCollectedPaise),
      collectedCount: deferredCollectedCount,
      items: deferredItems,
    },
    businessPosition: {
      totalActiveStudents: Number(studentsRes.totalDocs ?? 0),
      totalActiveTeachers: Number(teachersRes.totalDocs ?? 0),
      totalActiveAllocations: activeAllocs.length,
      totalMonthlyTuitionValue: toRupees(totalMonthlyTuitionPaise),
      totalMonthlyTeacherPayoutObligation: toRupees(totalMonthlyTeacherPayoutPaise),
      estimatedMonthlyCommission: toRupees(estimatedMonthlyCommissionPaise),
      actualCommissionCollected: toRupees(actualCommissionCollectedPaise),
      pendingCommissionReceivables: toRupees(pendingCommissionReceivablesPaise),
      pendingRegistrationReceivables: toRupees(deferredPendingPaise),
      totalAssessmentVolume: tests.filter((t) => t.status !== 'cancelled').length,
      assessmentRevenue: toRupees(cur.assessmentRevenuePaise),
      pendingTesterPayouts: toRupees(pendingTesterPayablesPaise),
      monthlyFixedExpenses: toRupees(fixedMonthlyExpensesPaise),
      variableOperatingExpenses: toRupees(variableMonthlyExpensesPaise),
      currentOperatingProfit: toRupees(cur.netOperatingProfitPaise),
      currentCashBalance: cashConfigured ? toRupees(openingCashPaise + cur.netCashFlowPaise) : null,
    },
    recentTransactions: txns.slice(0, 10).map(serializeTransaction),
  }
}

export async function getRevenueAnalytics(payload: Payload, sp: URLSearchParams) {
  const overview = await getOverviewDashboard(payload, sp)
  const settings = await getFinancialSettings(payload)
  const bp = overview.businessPosition
  const totalRev = overview.kpis.totalGrossRevenue.amount
  const activeStudents = bp.totalActiveStudents || 0
  const activeAllocs = bp.totalActiveAllocations || 0

  return {
    period: overview.period,
    totals: {
      totalGrossRevenue: totalRev,
      commissionRevenue: overview.kpis.teacherCommissionRevenue.amount,
      assessmentRevenue: overview.kpis.assessmentRevenue.amount,
      avgRevenuePerActiveStudent: activeStudents > 0 ? Math.round((totalRev / activeStudents) * 100) / 100 : 0,
      avgCommissionPerActiveAllocation:
        activeAllocs > 0 ? Math.round((bp.estimatedMonthlyCommission / activeAllocs) * 100) / 100 : 0,
      paidAssessmentsCount: overview.kpis.assessmentRevenue.context,
      revenueGrowthPercent: overview.kpis.totalGrossRevenue.changePercent,
    },
    categories: overview.revenueSources.map((s) => ({
      ...s,
      sharePercent: totalRev > 0 ? Math.round((s.amount / totalRev) * 10000) / 100 : 0,
    })),
    monthlyTrend: overview.monthlyTrend,
    collectionStatus: {
      collectedCommission: bp.actualCommissionCollected,
      pendingReceivables: bp.pendingCommissionReceivables,
      cashInflows: overview.cashFlow.inflows,
    },
    futureSourcesConfig: settings.futureRevenueSources,
  }
}

export const REPORT_TYPES = [
  'monthly_pnl',
  'annual_pnl',
  'revenue_breakdown',
  'expense_breakdown',
  'teacher_commission',
  'teacher_payout',
  'assessment_revenue',
  'cash_flow',
  'outstanding_receivables',
  'outstanding_payables',
  'transaction_ledger',
  'held_registration_deposits',
] as const

export async function generateFinancialReport(payload: Payload, sp: URLSearchParams, admin: AuthUserRecord) {
  const reportType = String(sp.get('type') || 'monthly_pnl')
  if (!(REPORT_TYPES as readonly string[]).includes(reportType)) {
    throw new ServiceError('Invalid report type.', 400)
  }

  const periodParam = reportType === 'annual_pnl' ? 'this_year' : sp.get('period') || 'this_month'
  const cloned = new URLSearchParams(sp.toString())
  cloned.set('period', periodParam)

  const overview = await getOverviewDashboard(payload, cloned)

  let columns: { key: string; label: string }[] = []
  let rows: Record<string, any>[] = []
  let summary: Record<string, any> = {}

  if (reportType === 'monthly_pnl' || reportType === 'annual_pnl') {
    columns = [
      { key: 'lineItem', label: 'Line Item' },
      { key: 'category', label: 'Category' },
      { key: 'amount', label: 'Amount (INR)' },
    ]
    rows = [
      { lineItem: 'Teacher Matching Commission', category: 'Revenue', amount: overview.kpis.teacherCommissionRevenue.amount },
      { lineItem: 'Assessment Revenue', category: 'Revenue', amount: overview.kpis.assessmentRevenue.amount },
      {
        lineItem: 'Teacher Registration Revenue',
        category: 'Revenue',
        amount: overview.revenueSources.find((r) => r.key === 'teacher_registration')?.amount ?? 0,
      },
      { lineItem: 'Total Gross Revenue', category: 'Subtotal', amount: overview.kpis.totalGrossRevenue.amount },
      { lineItem: 'Gross Profit', category: 'Subtotal', amount: overview.kpis.grossProfit.amount },
      { lineItem: 'Operating & Direct Expenses', category: 'Expense', amount: overview.kpis.totalExpenses.amount },
      { lineItem: 'Net Operating Profit / Loss', category: 'Net Result', amount: overview.kpis.netOperatingProfit.amount },
      {
        lineItem: 'Held Registration Deposits (Unallocated Teachers — Excluded from Revenue)',
        category: 'Refund-Guarded Escrow',
        amount: overview.registrationEscrow?.heldAmount ?? 0,
      },
    ]
    summary = {
      grossRevenue: overview.kpis.totalGrossRevenue.amount,
      grossProfit: overview.kpis.grossProfit.amount,
      totalExpenses: overview.kpis.totalExpenses.amount,
      netOperatingProfit: overview.kpis.netOperatingProfit.amount,
    }
  } else if (reportType === 'revenue_breakdown') {
    columns = [
      { key: 'label', label: 'Revenue Source' },
      { key: 'amount', label: 'Amount (INR)' },
      { key: 'status', label: 'Status' },
    ]
    rows = overview.revenueSources.map((r) => ({
      label: r.label,
      amount: r.amount,
      status: r.inactive ? 'Inactive' : 'Active',
    }))
    summary = { totalGrossRevenue: overview.kpis.totalGrossRevenue.amount }
  } else if (reportType === 'expense_breakdown') {
    columns = [
      { key: 'category', label: 'Category' },
      { key: 'amount', label: 'Amount (INR)' },
    ]
    rows = overview.expenseBreakdown
    summary = { totalExpenses: overview.kpis.totalExpenses.amount }
  } else if (reportType === 'cash_flow') {
    columns = [
      { key: 'item', label: 'Cash Flow Component' },
      { key: 'amount', label: 'Amount (INR)' },
    ]
    rows = [
      { item: 'Actual Cash Inflows', amount: overview.cashFlow.inflows },
      { item: 'Actual Cash Outflows', amount: -overview.cashFlow.outflows },
      { item: 'Net Cash Flow', amount: overview.cashFlow.netCashFlow },
    ]
    summary = overview.cashFlow
  } else if (reportType === 'held_registration_deposits') {
    const escrow = overview.registrationEscrow
    columns = [
      { key: 'teacherName', label: 'Teacher' },
      { key: 'email', label: 'Email' },
      { key: 'paidAt', label: 'Paid Date' },
      { key: 'amount', label: 'Deposit (INR)' },
      { key: 'guaranteeDeadline', label: '6-Month Deadline' },
      { key: 'daysRemaining', label: 'Days Left' },
      { key: 'status', label: 'Escrow Status' },
    ]
    rows = (escrow?.items || []).map((item) => ({
      teacherName: item.teacherName,
      email: item.email,
      paidAt: String(item.paidAt || '').slice(0, 10),
      amount: item.amount,
      guaranteeDeadline: String(item.guaranteeDeadline || '').slice(0, 10),
      daysRemaining: item.daysRemaining,
      status: item.status,
    }))
    summary = {
      heldAmount: escrow?.heldAmount ?? 0,
      heldTeachersCount: escrow?.heldCount ?? 0,
      earnedRegistrationAmount: escrow?.earnedAmount ?? 0,
      refundEligibleAmount: escrow?.refundEligibleAmount ?? 0,
    }
  } else {
    // Detailed ledger-backed reports
    const includeTest = sp.get('includeTest') === 'true'
    const txnsRes = await (payload as any).find({
      collection: 'financial-transactions',
      where: {
        and: [
          ...(includeTest ? [] : [{ isTestMode: { equals: false } }]),
          { transactionDate: { greater_than_equal: overview.period.startIso } },
          { transactionDate: { less_than_equal: overview.period.endIso } },
        ],
      },
      sort: '-transactionDate',
      limit: 500,
      depth: 1,
      overrideAccess: true,
    })
    const testSets = await getTestRecordSets(payload)
    const serialized = (txnsRes.docs as Record<string, any>[])
      .filter((t) => includeTest || !isTestTransaction(t, testSets))
      .map(serializeTransaction)
    columns = [
      { key: 'transactionCode', label: 'Transaction ID' },
      { key: 'transactionDate', label: 'Date' },
      { key: 'transactionType', label: 'Type' },
      { key: 'description', label: 'Description' },
      { key: 'grossAmount', label: 'Gross (INR)' },
      { key: 'directCost', label: 'Direct Cost (INR)' },
      { key: 'netAmount', label: 'Net (INR)' },
      { key: 'paymentStatus', label: 'Status' },
    ]
    rows = serialized
    summary = { count: rows.length }
  }

  if (sp.get('auditExport') === 'true') {
    await writeFinancialAuditLog(payload, {
      action: 'financial_report_exported',
      entityType: 'financial-reports',
      entityId: reportType,
      actorId: admin.id,
      reason: `Exported ${reportType} (${overview.period.label})`,
    })
  }

  return {
    reportType,
    generatedAt: new Date().toISOString(),
    period: overview.period,
    brand: 'Wellfind Academic',
    summary,
    columns,
    rows,
  }
}
