import { getPayload } from 'payload'
import config from '@/payload.config'
import { isStaffUser } from '@/lib/permissions'

export async function OPTIONS(): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With',
    },
  })
}

function fmtDateDMY(raw: unknown): string {
  if (!raw) return ''
  const s = String(raw)
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) return `${m[3]}-${m[2]}-${m[1]}`
  const d = new Date(s)
  if (Number.isNaN(d.getTime())) return ''
  return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`
}

function getISTDateParts(raw: unknown): { year: number; month: number } | null {
  if (!raw) return null
  const d = new Date(String(raw))
  if (Number.isNaN(d.getTime())) return null
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(d)
  const year = Number(parts.find((p) => p.type === 'year')?.value)
  const month = Number(parts.find((p) => p.type === 'month')?.value)
  if (!year || !month) return null
  return { year, month }
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

function isInRange(
  raw: unknown,
  range: string,
  targetYear: number,
  targetMonth: number | null,
): boolean {
  if (range === 'lifetime') return true
  const p = getISTDateParts(raw)
  if (!p) return false
  if (range === 'monthly') return p.year === targetYear && p.month === targetMonth
  if (range === 'yearly') {
    if (p.year !== targetYear) return false
    return targetMonth ? p.month === targetMonth : true
  }
  return true
}

export async function GET(request: Request): Promise<Response> {
  try {
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    if (!user) return Response.json({ error: 'Authentication required.' }, { status: 401 })
    if (!isStaffUser(user)) {
      return Response.json({ error: 'Admin access required.' }, { status: 403 })
    }

    const url = new URL(request.url)
    const rawRange = (url.searchParams.get('range') || 'lifetime').toLowerCase()
    const range = rawRange === 'monthly' || rawRange === 'yearly' ? rawRange : 'lifetime'
    const nowParts = getISTDateParts(new Date().toISOString()) || { year: new Date().getFullYear(), month: new Date().getMonth() + 1 }

    const parsedYear = Number.parseInt(url.searchParams.get('year') || '', 10)
    const selectedYear = parsedYear >= 2000 && parsedYear <= 2100 ? parsedYear : nowParts.year

    const rawMonth = (url.searchParams.get('month') || '').toLowerCase()
    const parsedMonth = Number.parseInt(rawMonth, 10)
    let selectedMonth: number | null = null
    if (range === 'monthly') {
      selectedMonth = parsedMonth >= 1 && parsedMonth <= 12 ? parsedMonth : nowParts.month
    } else if (range === 'yearly') {
      selectedMonth = rawMonth !== 'all' && parsedMonth >= 1 && parsedMonth <= 12 ? parsedMonth : null
    }

    const rangeLabel = range === 'monthly'
      ? `${MONTH_NAMES[(selectedMonth || nowParts.month) - 1]} ${selectedYear}`
      : range === 'yearly'
        ? selectedMonth
          ? `${MONTH_NAMES[selectedMonth - 1]} ${selectedYear}`
          : `Year ${selectedYear} (All Months)`
        : 'Lifetime'

    const [teachersRes, paymentsRes, demoRes, expensesRes] = await Promise.all([
      (payload as any).find({
        collection: 'teacher-profiles',
        sort: '-createdAt',
        limit: 500,
        depth: 0,
        overrideAccess: true,
      }).catch(() => ({ docs: [] })),
      (payload as any).find({
        collection: 'tuition-fee-payments',
        sort: '-createdAt',
        limit: 500,
        depth: 1,
        overrideAccess: true,
      }).catch(() => ({ docs: [] })),
      (payload as any).find({
        collection: 'demo-requests',
        limit: 500,
        depth: 1,
        overrideAccess: true,
      }).catch(() => ({ docs: [] })),
      (payload as any).find({
        collection: 'business-expenses',
        limit: 500,
        depth: 0,
        overrideAccess: true,
      }).catch(() => ({ docs: [] })),
    ])

    const teachers = Array.isArray(teachersRes?.docs) ? teachersRes.docs : []
    const payments = Array.isArray(paymentsRes?.docs) ? paymentsRes.docs : []
    const demos = Array.isArray(demoRes?.docs) ? demoRes.docs : []
    const expenses = Array.isArray(expensesRes?.docs) ? expensesRes.docs : []

    const yearSet = new Set<number>([nowParts.year])
    for (const t of teachers) {
      const regFee = t.registrationFee && typeof t.registrationFee === 'object' ? t.registrationFee : {}
      const p = getISTDateParts(regFee.paidAt || t.createdAt)
      if (p) yearSet.add(p.year)
    }
    for (const pay of payments) {
      const p = getISTDateParts(pay.paidAt || pay.createdAt)
      if (p) yearSet.add(p.year)
    }
    for (const e of expenses) {
      const p = getISTDateParts(e.expenseDate || e.date || e.createdAt)
      if (p) yearSet.add(p.year)
    }
    const availableYears = Array.from(yearSet).sort((a, b) => b - a)

    // 1. Teacher Registration Plan Revenue
    const registrationRows: any[] = []
    let registrationRevenue = 0
    let threeMonthCount = 0
    let sixMonthCount = 0

    for (const t of teachers) {
      const regFee = t.registrationFee && typeof t.registrationFee === 'object' ? t.registrationFee : {}
      const paid = Boolean(t.isLiveOnMap) || regFee.status === 'paid'
      if (!paid) continue
      const rawDate = regFee.paidAt || t.createdAt || ''
      if (!isInRange(rawDate, range, selectedYear, selectedMonth)) continue
      const isSixMo = t.planType === '1_year'
      const defaultAmt = isSixMo ? 499 : 299
      const amount = Number(regFee.amount) > 0 ? Number(regFee.amount) : defaultAmt
      registrationRevenue += amount
      if (isSixMo) sixMonthCount += 1
      else threeMonthCount += 1

      registrationRows.push({
        id: `reg-${t.id}`,
        teacherId: t.id,
        name: String(t.name ?? 'Teacher'),
        plan: isSixMo ? '6 Months (₹499)' : '3 Months (₹299)',
        amount,
        status: 'paid',
        method: String(regFee.paymentMethod || 'online'),
        ref: String(regFee.transactionRef || regFee.paymentId || ''),
        date: fmtDateDMY(rawDate),
        rawDate,
      })
    }

    // 2. Smart Tracking Advance Online Payments (Parent -> Wellfind)
    const smartPaymentRows: any[] = []
    let smartCollectedTotal = 0
    let teacherPayoutsReleased = 0

    for (const p of payments) {
      const amt = Number(p.amountPaid || 0)
      if (amt <= 0) continue
      const rawDate = p.paidAt || p.createdAt || ''
      if (!isInRange(rawDate, range, selectedYear, selectedMonth)) continue
      const dr = typeof p.demoRequest === 'object' && p.demoRequest ? p.demoRequest : null
      const req = dr?.requirement && typeof dr.requirement === 'object' ? dr.requirement : null
      if (p.paymentMethod === 'online') {
        smartCollectedTotal += amt
        smartPaymentRows.push({
          id: `pay-${p.id}`,
          name: String(req?.name || 'Parent / Student'),
          receiptNumber: String(p.receiptNumber || ''),
          monthKey: String(p.monthKey || ''),
          amount: amt,
          method: 'online',
          status: p.status || 'paid',
          date: fmtDateDMY(rawDate),
          rawDate,
        })
      } else if (p.markedByRole === 'teacher') {
        teacherPayoutsReleased += amt
      }
    }

    // 3. Active Smart & Base (Normal) Plan Counts + Estimated SaaS Margin
    const activeConfirmedPairs = demos.filter((d: any) => d.bookingStatus === 'confirmed')
    const activeSmartPairs = activeConfirmedPairs.filter((d: any) =>
      String(d.trackingMode ?? '').toLowerCase() === 'smart' || Boolean(d.saasOptIn),
    )
    const activeNormalPairs = activeConfirmedPairs.filter((d: any) =>
      !(String(d.trackingMode ?? '').toLowerCase() === 'smart' || Boolean(d.saasOptIn)),
    )
    const activeSmartPool = activeSmartPairs.reduce((s: number, d: any) => s + (Number(d.agreedMonthlyFee) || 0), 0)
    const saasMarginEstimate = (range === 'monthly' || (range === 'yearly' && selectedMonth !== null))
      ? activeSmartPairs.length * 200
      : Math.max(smartPaymentRows.length, activeSmartPairs.length) * 200
    const pendingTeacherPayouts = Math.max(0, smartCollectedTotal - teacherPayoutsReleased - saasMarginEstimate)

    // 4. Read-only Total Expenses from existing business-expenses collection (filtered by range)
    const totalExpenses = expenses
      .filter((e: any) => isInRange(e.expenseDate || e.date || e.createdAt, range, selectedYear, selectedMonth))
      .reduce((s: number, e: any) => s + (Number(e.amount) || 0), 0)
    const totalGrossInflow = registrationRevenue + smartCollectedTotal
    const netEarnedRevenue = registrationRevenue + saasMarginEstimate
    const netBusinessProfit = netEarnedRevenue - totalExpenses
    const netBalance = totalGrossInflow - totalExpenses

    const combinedInflows = [
      ...registrationRows.map((r) => ({ ...r, category: 'Registration Fee' })),
      ...smartPaymentRows.map((r) => ({ ...r, category: 'Smart Plan Advance' })),
    ].sort((a, b) => String(b.rawDate).localeCompare(String(a.rawDate)))

    return Response.json({
      success: true,
      data: {
        range,
        rangeLabel,
        selectedYear,
        selectedMonth,
        availableYears,
        stats: {
          registrationRevenue,
          paidTeachersCount: registrationRows.length,
          threeMonthCount,
          sixMonthCount,
          smartCollectedTotal,
          smartPaymentsCount: smartPaymentRows.length,
          activeTotalPairs: activeConfirmedPairs.length,
          activeSmartPairs: activeSmartPairs.length,
          activeNormalPairs: activeNormalPairs.length,
          activeSmartPool,
          saasMarginEstimate,
          teacherPayoutsReleased,
          pendingTeacherPayouts,
          totalExpenses,
          totalGrossInflow,
          netEarnedRevenue,
          netBusinessProfit,
          netBalance,
        },
        registrationRows,
        smartPaymentRows,
        recentInflows: combinedInflows.slice(0, 12),
      },
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load Model 2 finance data.'
    return Response.json({ error: message }, { status: 500 })
  }
}
