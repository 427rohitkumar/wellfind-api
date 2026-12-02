/**
 * Date & period helpers anchored to Asia/Kolkata (+05:30).
 */

export const IST_OFFSET_MS = 330 * 60 * 1000
const DAY_MS = 86_400_000

export const REPORTING_PERIODS = [
  'today',
  'yesterday',
  'last_7_days',
  'last_30_days',
  'this_month',
  'last_month',
  'this_quarter',
  'this_year',
  'custom',
] as const
export type ReportingPeriod = (typeof REPORTING_PERIODS)[number]

/** Converts a UTC Date to an IST wall-clock Date (whose UTC getters return IST year/month/day). */
function toIstWall(d: Date): Date {
  return new Date(d.getTime() + IST_OFFSET_MS)
}

/** Converts an IST wall-clock Y/M/D H:m:s.ms back to a true UTC Date. */
function istWallToUtc(y: number, m0: number, d: number, hh = 0, mm = 0, ss = 0, ms = 0): Date {
  return new Date(Date.UTC(y, m0, d, hh, mm, ss, ms) - IST_OFFSET_MS)
}

export function currentMonthIST(now = new Date()): string {
  const w = toIstWall(now)
  return `${w.getUTCFullYear()}-${String(w.getUTCMonth() + 1).padStart(2, '0')}`
}

export function toIstDateKey(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso
  if (Number.isNaN(d.getTime())) return ''
  const w = toIstWall(d)
  return `${w.getUTCFullYear()}-${String(w.getUTCMonth() + 1).padStart(2, '0')}-${String(w.getUTCDate()).padStart(2, '0')}`
}

export function toIstMonthKey(iso: string | Date): string {
  return toIstDateKey(iso).slice(0, 7)
}

export function daysInMonth(yyyyMm: string): number {
  const [y, m] = yyyyMm.split('-').map(Number)
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

export interface PeriodRange {
  period: ReportingPeriod
  label: string
  startIso: string
  endIso: string
  prevStartIso: string
  prevEndIso: string
  months: string[]
}

function monthsBetween(start: Date, end: Date): string[] {
  const s = toIstWall(start)
  const e = toIstWall(end)
  const cur = new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), 1))
  const last = new Date(Date.UTC(e.getUTCFullYear(), e.getUTCMonth(), 1))
  const out: string[] = []
  while (cur <= last && out.length < 36) {
    out.push(`${cur.getUTCFullYear()}-${String(cur.getUTCMonth() + 1).padStart(2, '0')}`)
    cur.setUTCMonth(cur.getUTCMonth() + 1)
  }
  return out
}

export function resolvePeriodRange(
  rawPeriod: string | null | undefined,
  rawFrom?: string | null,
  rawTo?: string | null,
  now = new Date(),
): PeriodRange {
  const period: ReportingPeriod = (REPORTING_PERIODS as readonly string[]).includes(String(rawPeriod || ''))
    ? (rawPeriod as ReportingPeriod)
    : 'this_month'

  const w = toIstWall(now)
  const y = w.getUTCFullYear()
  const m = w.getUTCMonth()
  const d = w.getUTCDate()

  let start: Date
  let end: Date
  let label = 'This Month'

  if (period === 'today') {
    start = istWallToUtc(y, m, d, 0, 0, 0, 0)
    end = istWallToUtc(y, m, d, 23, 59, 59, 999)
    label = 'Today'
  } else if (period === 'yesterday') {
    start = istWallToUtc(y, m, d - 1, 0, 0, 0, 0)
    end = istWallToUtc(y, m, d - 1, 23, 59, 59, 999)
    label = 'Yesterday'
  } else if (period === 'last_7_days') {
    start = istWallToUtc(y, m, d - 6, 0, 0, 0, 0)
    end = istWallToUtc(y, m, d, 23, 59, 59, 999)
    label = 'Last 7 Days'
  } else if (period === 'last_30_days') {
    start = istWallToUtc(y, m, d - 29, 0, 0, 0, 0)
    end = istWallToUtc(y, m, d, 23, 59, 59, 999)
    label = 'Last 30 Days'
  } else if (period === 'last_month') {
    start = istWallToUtc(y, m - 1, 1, 0, 0, 0, 0)
    end = istWallToUtc(y, m, 0, 23, 59, 59, 999)
    label = 'Last Month'
  } else if (period === 'this_quarter') {
    const qStartMonth = Math.floor(m / 3) * 3
    start = istWallToUtc(y, qStartMonth, 1, 0, 0, 0, 0)
    end = istWallToUtc(y, qStartMonth + 3, 0, 23, 59, 59, 999)
    label = 'This Quarter'
  } else if (period === 'this_year') {
    // Indian Financial Year (April–March)
    const fyStartYear = m >= 3 ? y : y - 1
    start = istWallToUtc(fyStartYear, 3, 1, 0, 0, 0, 0)
    end = istWallToUtc(fyStartYear + 1, 3, 0, 23, 59, 59, 999)
    label = `FY ${fyStartYear}–${String(fyStartYear + 1).slice(2)}`
  } else if (period === 'custom' && rawFrom && rawTo) {
    const [fy, fm, fd] = rawFrom.split('-').map(Number)
    const [ty, tm, td] = rawTo.split('-').map(Number)
    if (fy && fm && fd && ty && tm && td) {
      start = istWallToUtc(fy, fm - 1, fd, 0, 0, 0, 0)
      end = istWallToUtc(ty, tm - 1, td, 23, 59, 59, 999)
      if (start > end) {
        const tmp = start
        start = end
        end = tmp
      }
      label = `${rawFrom} to ${rawTo}`
    } else {
      start = istWallToUtc(y, m, 1, 0, 0, 0, 0)
      end = istWallToUtc(y, m + 1, 0, 23, 59, 59, 999)
    }
  } else {
    start = istWallToUtc(y, m, 1, 0, 0, 0, 0)
    end = istWallToUtc(y, m + 1, 0, 23, 59, 59, 999)
    label = 'This Month'
  }

  const spanMs = Math.max(DAY_MS, end.getTime() - start.getTime() + 1)
  const prevEnd = new Date(start.getTime() - 1)
  const prevStart = new Date(start.getTime() - spanMs)

  return {
    period,
    label,
    startIso: start.toISOString(),
    endIso: end.toISOString(),
    prevStartIso: prevStart.toISOString(),
    prevEndIso: prevEnd.toISOString(),
    months: monthsBetween(start, end),
  }
}

export type ProrationPolicy =
  | 'anniversary_date'
  | 'calendar_days'
  | 'exact_30_days'
  | 'calendar_full_carryforward'
  | 'no_proration'

/**
 * Computes the start-date-to-same-date-next-month cycle (e.g. 2 Dec -> 2 Jan) in IST.
 */
export function computeAnniversaryCycle(
  joiningIso: string | null | undefined,
  referenceMonth = currentMonthIST(),
): { billingDay: number; cycleStartDate: string; nextDueDate: string } | null {
  if (!joiningIso) return null
  const d = new Date(joiningIso)
  if (Number.isNaN(d.getTime())) return null
  const w = toIstWall(d)
  const billingDay = w.getUTCDate()

  const [refY, refM] = referenceMonth.split('-').map(Number)
  const totalCur = daysInMonth(referenceMonth)
  const curDay = Math.min(billingDay, totalCur)
  const cycleStartDate = `${refY}-${String(refM).padStart(2, '0')}-${String(curDay).padStart(2, '0')}`

  const nextY = refM === 12 ? refY + 1 : refY
  const nextM = refM === 12 ? 1 : refM + 1
  const nextMonthKey = `${nextY}-${String(nextM).padStart(2, '0')}`
  const nextDay = Math.min(billingDay, daysInMonth(nextMonthKey))
  const nextDueDate = `${nextMonthKey}-${String(nextDay).padStart(2, '0')}`

  return { billingDay, cycleStartDate, nextDueDate }
}

/**
 * Calculates active days and proration factor for an allocation in a given `YYYY-MM` month.
 */
export function calcProrationForMonth(
  effectiveStartIso: string,
  effectiveEndIso: string | null | undefined,
  periodMonth: string,
  policy: ProrationPolicy = 'anniversary_date',
): { activeDays: number; totalDaysInMonth: number; prorationFactor: number } {
  const [y, m] = periodMonth.split('-').map(Number)
  const totalDays = daysInMonth(periodMonth)
  const monthStart = istWallToUtc(y, m - 1, 1, 0, 0, 0, 0)
  const monthEnd = istWallToUtc(y, m - 1, totalDays, 23, 59, 59, 999)

  const startDate = new Date(effectiveStartIso)
  if (Number.isNaN(startDate.getTime()) || startDate > monthEnd) {
    return { activeDays: 0, totalDaysInMonth: totalDays, prorationFactor: 0 }
  }
  const endDate = effectiveEndIso ? new Date(effectiveEndIso) : monthEnd
  if (Number.isNaN(endDate.getTime()) || endDate < monthStart) {
    return { activeDays: 0, totalDaysInMonth: totalDays, prorationFactor: 0 }
  }

  const overlapStart = startDate > monthStart ? startDate : monthStart
  const overlapEnd = endDate < monthEnd ? endDate : monthEnd
  const startDay = toIstWall(overlapStart).getUTCDate()
  const endDay = toIstWall(overlapEnd).getUTCDate()
  const activeDays = Math.max(0, endDay - startDay + 1)

  if (activeDays === 0) return { activeDays: 0, totalDaysInMonth: totalDays, prorationFactor: 0 }
  if (policy === 'anniversary_date' || policy === 'no_proration') {
    return { activeDays, totalDaysInMonth: totalDays, prorationFactor: 1 }
  }

  if (policy === 'calendar_full_carryforward') {
    const startWall = toIstWall(startDate)
    const startMonthKey = `${startWall.getUTCFullYear()}-${String(startWall.getUTCMonth() + 1).padStart(2, '0')}`
    const prevY = m === 1 ? y - 1 : y
    const prevM = m === 1 ? 12 : m - 1
    const prevMonthKey = `${prevY}-${String(prevM).padStart(2, '0')}`

    // Month 1: full charge/payout; unused days before startDay carry forward as credit to Month 2.
    if (startMonthKey === periodMonth) {
      return { activeDays, totalDaysInMonth: totalDays, prorationFactor: 1 }
    }
    if (startMonthKey === prevMonthKey && endDay >= totalDays) {
      const prevTotal = daysInMonth(prevMonthKey)
      const unusedDays = Math.max(0, startWall.getUTCDate() - 1)
      const creditFactor = unusedDays / prevTotal
      const factor = Math.max(0, Math.round((1 - creditFactor) * 10000) / 10000)
      return { activeDays, totalDaysInMonth: totalDays, prorationFactor: factor }
    }
  }

  if (activeDays >= totalDays) {
    return { activeDays, totalDaysInMonth: totalDays, prorationFactor: 1 }
  }

  const denom = policy === 'exact_30_days' ? 30 : totalDays
  const factor = Math.min(1, Math.round((activeDays / denom) * 10000) / 10000)
  return { activeDays, totalDaysInMonth: totalDays, prorationFactor: factor }
}
