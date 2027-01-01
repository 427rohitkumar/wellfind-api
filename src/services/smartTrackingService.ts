import type { Payload } from 'payload'
import { isStaffUser } from '@/lib/permissions'

export type SmartTrackingRole = 'teacher' | 'parent' | 'admin'

export interface VerifiedTuitionAccess {
  demoRequest: any
  role: SmartTrackingRole
  teacherUserId: number
  parentUserId: number
  teacherProfile: any
  requirement: any
}

export function relId(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val
  if (typeof val === 'string' && /^\d+$/.test(val)) return Number(val)
  if (val && typeof val === 'object' && 'id' in (val as Record<string, unknown>)) {
    return relId((val as Record<string, unknown>).id)
  }
  return null
}

/** Verifies the authenticated user is the linked teacher, parent, or an admin for this demo-request. */
export async function verifyDemoRequestAccess(
  payload: Payload,
  demoRequestIdRaw: string | number,
  user: any,
): Promise<{ ok: true; data: VerifiedTuitionAccess } | { ok: false; status: number; error: string }> {
  if (!user) return { ok: false, status: 401, error: 'Unauthorized' }
  const id = Number(demoRequestIdRaw)
  if (!Number.isFinite(id) || id <= 0) return { ok: false, status: 400, error: 'Invalid tuition ID' }

  const doc = await (payload as any)
    .findByID({ collection: 'demo-requests', id, depth: 2, overrideAccess: true })
    .catch(() => null)
  if (!doc) return { ok: false, status: 404, error: 'Tuition record not found' }

  const teacherProfile = typeof doc.teacher === 'object' && doc.teacher ? doc.teacher : null
  const requirement = typeof doc.requirement === 'object' && doc.requirement ? doc.requirement : null
  const teacherUserId = relId(doc.teacherUser) ?? relId(teacherProfile?.user) ?? 0
  const parentUserId = relId(doc.parentUser) ?? 0
  const userId = relId(user.id) ?? 0

  let role: SmartTrackingRole | null = null
  if (teacherUserId && userId === teacherUserId) role = 'teacher'
  else if (parentUserId && userId === parentUserId) role = 'parent'
  else if (isStaffUser(user) || user?.role === 'super_admin') role = 'admin'

  if (!role) return { ok: false, status: 403, error: 'You do not have access to this tuition tracker.' }

  return {
    ok: true,
    data: {
      demoRequest: doc,
      role,
      teacherUserId,
      parentUserId,
      teacherProfile,
      requirement,
    },
  }
}

/** Current date key in IST (YYYY-MM-DD). */
export function istDateKey(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

/** Current month key in IST (YYYY-MM). */
export function istMonthKey(date: Date = new Date()): string {
  return istDateKey(date).slice(0, 7)
}

/** Haversine distance in meters between two GPS coordinates. */
export function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6_371_000
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)))
}

export function isWithinProximity(distanceMeters: number | null, maxMeters = 300): boolean {
  if (distanceMeters === null || !Number.isFinite(distanceMeters)) return false
  return distanceMeters <= maxMeters
}

/** Parse a slot time like "5:00 PM", "17:30", or "5 PM - 6 PM" into minutes since midnight. */
export function parseSlotStartMinutes(preferredSlot?: string | null): number | null {
  const raw = String(preferredSlot ?? '').trim()
  if (!raw) return null
  const match = raw.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i)
  if (!match) return null
  let hour = Number(match[1])
  const min = Number(match[2] ?? 0)
  const ampm = (match[3] ?? '').toLowerCase()
  if (!Number.isFinite(hour) || !Number.isFinite(min) || min > 59 || hour > 23) return null
  if (ampm === 'pm' && hour < 12) hour += 12
  if (ampm === 'am' && hour === 12) hour = 0
  return hour * 60 + min
}

/** Returns minutes late relative to preferredSlot in IST. Only > 15 min is flagged as late. */
export function computeLateStatus(
  preferredSlot: string | null | undefined,
  checkInDate: Date,
): { isLate: boolean; lateMinutes: number } {
  const slotMin = parseSlotStartMinutes(preferredSlot)
  if (slotMin === null) return { isLate: false, lateMinutes: 0 }

  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(checkInDate)
  const hh = Number(parts.find(p => p.type === 'hour')?.value ?? 0)
  const mm = Number(parts.find(p => p.type === 'minute')?.value ?? 0)
  const nowMin = (hh % 24) * 60 + mm
  const diff = nowMin - slotMin
  if (diff > 15) return { isLate: true, lateMinutes: diff }
  return { isLate: false, lateMinutes: 0 }
}

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const

/** Returns active weekday numbers (0=Sun..6=Sat) for a teachingSchedule code. */
export function getScheduleWeekdays(teachingSchedule?: string | null): number[] {
  const code = String(teachingSchedule ?? 'mon_fri').toLowerCase()
  if (code.includes('sat')) return [1, 2, 3, 4, 5, 6]
  if (code.includes('sun') || code.includes('all')) return [0, 1, 2, 3, 4, 5, 6]
  if (code.includes('alt')) return [1, 3, 5]
  return [1, 2, 3, 4, 5]
}

export interface TimetableDay {
  dateKey: string
  dayLabel: string
  isClassDay: boolean
  slot: string
  isToday: boolean
  reminderMinutesBefore: number
  status: 'scheduled' | 'in_progress' | 'completed' | 'cancelled' | 'off'
}

/** ST-04: Builds a 7-day rolling smart timetable from teachingSchedule and existing sessions. */
export function buildWeeklyTimetable(
  teachingSchedule: string | null | undefined,
  preferredSlot: string | null | undefined,
  sessions: any[],
  now: Date = new Date(),
): TimetableDay[] {
  const activeDays = new Set(getScheduleWeekdays(teachingSchedule))
  const todayKey = istDateKey(now)
  const slot = preferredSlot || 'Flexible'
  const byDate = new Map<string, any>()
  for (const s of sessions ?? []) {
    if (s?.sessionDate) byDate.set(String(s.sessionDate), s)
  }

  const out: TimetableDay[] = []
  for (let i = 0; i < 7; i++) {
    const d = new Date(now.getTime() + i * 86_400_000)
    const dateKey = istDateKey(d)
    // Compute weekday in IST
    const istDayName = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', weekday: 'short' }).format(d)
    const dow = DAY_LABELS.findIndex(lbl => lbl.toLowerCase() === istDayName.slice(0, 3).toLowerCase())
    const isClassDay = activeDays.has(dow === -1 ? d.getUTCDay() : dow)
    const session = byDate.get(dateKey)
    let status: TimetableDay['status'] = isClassDay ? 'scheduled' : 'off'
    if (session?.status === 'completed') status = 'completed'
    else if (session?.status === 'in_progress' || session?.status === 'late') status = 'in_progress'
    else if (session?.status === 'cancelled') status = 'cancelled'

    out.push({
      dateKey,
      dayLabel: istDayName,
      isClassDay,
      slot,
      isToday: dateKey === todayKey,
      reminderMinutesBefore: 30,
      status,
    })
  }
  return out
}

/** ST-05: Computes syllabus completion summary. */
export function computeSyllabusSummary(items: any[]) {
  const list = Array.isArray(items) ? items : []
  const total = list.length
  const completed = list.filter(i => i?.status === 'completed').length
  const inProgress = list.filter(i => i?.status === 'in_progress').length
  const notStarted = Math.max(0, total - completed - inProgress)
  const completionPercent = total === 0
    ? 0
    : Math.round(
        list.reduce((sum, i) => {
          if (i?.status === 'completed') return sum + 100
          if (i?.status === 'in_progress') return sum + (Number(i?.progressPercent) > 0 ? Number(i.progressPercent) : 50)
          return sum
        }, 0) / total,
      )
  return { total, completed, inProgress, notStarted, completionPercent }
}

/** ST-06 & ST-07: Calculates percentage, letter grade, and weak-topic flag (< 60%). */
export function computeGradeAndFlag(marksObtained: number, maxMarks: number): {
  percentage: number
  grade: string
  isWeakTopic: boolean
} {
  const safeMax = Math.max(1, Number(maxMarks) || 1)
  const safeMarks = Math.min(safeMax, Math.max(0, Number(marksObtained) || 0))
  const percentage = Math.round((safeMarks / safeMax) * 1000) / 10
  let grade = 'D'
  if (percentage >= 90) grade = 'A+'
  else if (percentage >= 80) grade = 'A'
  else if (percentage >= 70) grade = 'B+'
  else if (percentage >= 60) grade = 'B'
  else if (percentage >= 45) grade = 'C'
  return { percentage, grade, isWeakTopic: percentage < 60 }
}

/** ST-06: Annotates tests sorted newest-first with trend arrows (up / down / flat / first). */
export function annotateTestTrends(tests: any[]) {
  const sorted = [...(tests ?? [])].sort((a, b) => String(b.testDate || '').localeCompare(String(a.testDate || '')))
  return sorted.map((t, idx) => {
    const prev = sorted.slice(idx + 1).find(p => String(p.subject || '').toLowerCase() === String(t.subject || '').toLowerCase())
    let trend: 'up' | 'down' | 'flat' | 'first' = 'first'
    let delta = 0
    if (prev) {
      delta = Math.round((Number(t.percentage || 0) - Number(prev.percentage || 0)) * 10) / 10
      trend = delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat'
    }
    return { ...t, trend, trendDelta: delta }
  })
}

/** ST-07: Extracts chapters / topics scoring below 60%. */
export function computeWeakTopics(tests: any[]) {
  const weak = (tests ?? [])
    .filter(t => Number(t?.percentage ?? 100) < 60)
    .map(t => ({
      testId: t.id,
      subject: String(t.subject || 'Subject'),
      chapterTitle: String(t.chapterTitle || t.title || 'Topic'),
      percentage: Number(t.percentage || 0),
      grade: String(t.grade || 'D'),
      testDate: String(t.testDate || ''),
    }))
  return weak.sort((a, b) => a.percentage - b.percentage)
}

/** Expected classes in a given YYYY-MM month based on teachingSchedule. */
export function countExpectedClassesInMonth(monthKey: string, teachingSchedule?: string | null): number {
  const m = monthKey.match(/^(\d{4})-(\d{2})$/)
  if (!m) return 20
  const year = Number(m[1])
  const month = Number(m[2])
  const active = new Set(getScheduleWeekdays(teachingSchedule))
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  let count = 0
  for (let d = 1; d <= daysInMonth; d++) {
    const dow = new Date(Date.UTC(year, month - 1, d)).getUTCDay()
    if (active.has(dow)) count++
  }
  return Math.max(1, count)
}

/** ST-09: Monthly attendance-linked fee ledger pairing confirmed classes with agreedMonthlyFee. */
export function computeMonthlyFeeLedger(input: {
  monthKey: string
  sessions: any[]
  payments: any[]
  agreedMonthlyFee: number
  teachingSchedule?: string | null
}) {
  const monthSessions = (input.sessions ?? []).filter(s => String(s?.sessionDate || '').startsWith(input.monthKey))
  const confirmedClasses = monthSessions.filter(s => s?.status === 'completed').length
  const expectedClasses = countExpectedClassesInMonth(input.monthKey, input.teachingSchedule)
  const agreedMonthlyFee = Math.max(0, Math.round(Number(input.agreedMonthlyFee) || 0))
  const perClassValue = expectedClasses > 0 ? Math.round(agreedMonthlyFee / expectedClasses) : 0
  const proRataAmount = expectedClasses > 0
    ? Math.min(agreedMonthlyFee, Math.round((confirmedClasses / expectedClasses) * agreedMonthlyFee))
    : agreedMonthlyFee

  const monthPayments = (input.payments ?? []).filter(p => String(p?.monthKey || '') === input.monthKey)
  const totalPaid = monthPayments.reduce((sum, p) => sum + Math.max(0, Number(p?.amountPaid) || 0), 0)
  const balanceDue = Math.max(0, agreedMonthlyFee - totalPaid)
  const attendancePercent = expectedClasses > 0
    ? Math.min(100, Math.round((confirmedClasses / expectedClasses) * 100))
    : 0
  const paymentStatus: 'paid' | 'partial' | 'pending' =
    totalPaid >= agreedMonthlyFee && agreedMonthlyFee > 0
      ? 'paid'
      : totalPaid > 0
        ? 'partial'
        : 'pending'

  return {
    monthKey: input.monthKey,
    confirmedClasses,
    expectedClasses,
    attendancePercent,
    agreedMonthlyFee,
    perClassValue,
    proRataAmount,
    totalPaid,
    balanceDue,
    paymentStatus,
    payments: monthPayments,
  }
}

export function generateReceiptNumber(monthKey: string, demoRequestId: number): string {
  const cleanMonth = monthKey.replace('-', '')
  const rand = Math.floor(1000 + Math.random() * 9000)
  return `WF-M2-${cleanMonth}-${demoRequestId}-${rand}`
}

export interface BillingCycleInfo {
  isAnchored: boolean
  cycleStartDate: string // YYYY-MM-DD
  cycleEndDate: string   // YYYY-MM-DD (day before nextDueDate)
  nextDueDate: string    // YYYY-MM-DD (same day next month)
  cycleKey: string       // YYYY-MM-DD of cycle start
  daysRemaining: number
}

function clampDay(year: number, monthZeroIdx: number, day: number): Date {
  const daysInMonth = new Date(Date.UTC(year, monthZeroIdx + 1, 0)).getUTCDate()
  return new Date(Date.UTC(year, monthZeroIdx, Math.min(day, daysInMonth)))
}

function fmtUtcDate(d: Date): string {
  return d.toISOString().slice(0, 10)
}

/** Computes the exact monthly billing cycle anchored on classStartedAt (e.g. 29 Dec -> 29 Jan). */
export function computeBillingCycle(
  classStartedAt: string | null | undefined,
  now: Date = new Date(),
): BillingCycleInfo {
  const todayKey = istDateKey(now)
  const [ty, tm, td] = todayKey.split('-').map(Number)
  const todayUtc = new Date(Date.UTC(ty, tm - 1, td))

  if (!classStartedAt || !Number.isFinite(Date.parse(classStartedAt))) {
    const start = new Date(Date.UTC(ty, tm - 1, 1))
    const next = new Date(Date.UTC(ty, tm, 1))
    const end = new Date(next.getTime() - 86_400_000)
    return {
      isAnchored: false,
      cycleStartDate: fmtUtcDate(start),
      cycleEndDate: fmtUtcDate(end),
      nextDueDate: fmtUtcDate(next),
      cycleKey: fmtUtcDate(start),
      daysRemaining: Math.max(0, Math.round((next.getTime() - todayUtc.getTime()) / 86_400_000)),
    }
  }

  const anchorKey = istDateKey(new Date(classStartedAt))
  const [ay, am, ad] = anchorKey.split('-').map(Number)
  const anchorUtc = new Date(Date.UTC(ay, am - 1, ad))

  // If start date is in the future, the first cycle is [anchor, anchor + 1 month)
  if (anchorUtc.getTime() > todayUtc.getTime()) {
    const next = clampDay(ay, am, ad)
    const end = new Date(next.getTime() - 86_400_000)
    return {
      isAnchored: true,
      cycleStartDate: fmtUtcDate(anchorUtc),
      cycleEndDate: fmtUtcDate(end),
      nextDueDate: fmtUtcDate(next),
      cycleKey: fmtUtcDate(anchorUtc),
      daysRemaining: Math.max(0, Math.round((next.getTime() - todayUtc.getTime()) / 86_400_000)),
    }
  }

  // Advance cycle start month by month until nextDueDate > todayUtc
  let cycleYear = ty
  let cycleMonthIdx = tm - 1
  let start = clampDay(cycleYear, cycleMonthIdx, ad)
  if (start.getTime() > todayUtc.getTime()) {
    cycleMonthIdx -= 1
    if (cycleMonthIdx < 0) {
      cycleMonthIdx = 11
      cycleYear -= 1
    }
    start = clampDay(cycleYear, cycleMonthIdx, ad)
  }
  const nextMonthIdx = cycleMonthIdx + 1
  const next = clampDay(
    nextMonthIdx > 11 ? cycleYear + 1 : cycleYear,
    nextMonthIdx > 11 ? 0 : nextMonthIdx,
    ad,
  )
  const end = new Date(next.getTime() - 86_400_000)

  return {
    isAnchored: true,
    cycleStartDate: fmtUtcDate(start),
    cycleEndDate: fmtUtcDate(end),
    nextDueDate: fmtUtcDate(next),
    cycleKey: fmtUtcDate(start),
    daysRemaining: Math.max(0, Math.round((next.getTime() - todayUtc.getTime()) / 86_400_000)),
  }
}

export interface DemoTrialInfo {
  demoDays: number // 1, 2, or 3 (default 2)
  demoDatesCompleted: string[] // actual YYYY-MM-DD dates marked (gaps allowed)
  demoCount: number // count of actual demo visits completed
  firstDemoDate: string | null
  lastDemoDate: string | null
  demoStartDate: string | null
  demoEndDate: string | null // first day AFTER demo (payment required on/after this date)
  isInDemo: boolean
  daysElapsed: number
  daysRemaining: number
}

export function normalizeDemoDates(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const valid = new Set<string>()
  for (const item of raw) {
    const s = String(item ?? '').trim().slice(0, 10)
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) valid.add(s)
  }
  return Array.from(valid).sort()
}

export function computeDemoTrialInfo(
  demoRequest: any,
  now: Date = new Date(),
): DemoTrialInfo {
  const rawDays = Number(demoRequest?.demoDays)
  const demoDays = rawDays === 1 || rawDays === 2 || rawDays === 3 ? rawDays : 2
  const demoDatesCompleted = normalizeDemoDates(demoRequest?.demoDatesCompleted)
  const hasExplicitDates = demoDatesCompleted.length > 0
  const demoCount = demoDatesCompleted.length
  const firstDemoDate = demoDatesCompleted[0] ?? null
  const lastDemoDate = demoDatesCompleted[demoDatesCompleted.length - 1] ?? null

  // When explicit demo visits are marked (gaps allowed), count strictly from actual marked dates.
  if (hasExplicitDates) {
    const hasStarted = Boolean(demoRequest?.classStartedAt)
    const isInDemo = !hasStarted && demoCount < demoDays
    return {
      demoDays,
      demoDatesCompleted,
      demoCount,
      firstDemoDate,
      lastDemoDate,
      demoStartDate: firstDemoDate,
      demoEndDate: lastDemoDate,
      isInDemo,
      daysElapsed: demoCount,
      daysRemaining: Math.max(0, demoDays - demoCount),
    }
  }

  const anchorRaw = demoRequest?.confirmedAt || demoRequest?.respondedAt || demoRequest?.createdAt || null
  if (!anchorRaw || !Number.isFinite(Date.parse(String(anchorRaw)))) {
    return {
      demoDays,
      demoDatesCompleted: [],
      demoCount: 0,
      firstDemoDate: null,
      lastDemoDate: null,
      demoStartDate: null,
      demoEndDate: null,
      isInDemo: false,
      daysElapsed: 0,
      daysRemaining: 0,
    }
  }

  const startKey = istDateKey(new Date(String(anchorRaw)))
  const todayKey = istDateKey(now)
  const [sy, sm, sd] = startKey.split('-').map(Number)
  const [ty, tm, td] = todayKey.split('-').map(Number)
  const startUtc = new Date(Date.UTC(sy, sm - 1, sd))
  const todayUtc = new Date(Date.UTC(ty, tm - 1, td))
  const endUtc = new Date(startUtc.getTime() + demoDays * 86_400_000)

  const diffDays = Math.floor((todayUtc.getTime() - startUtc.getTime()) / 86_400_000)
  const isInDemo = diffDays >= 0 && diffDays < demoDays
  return {
    demoDays,
    demoDatesCompleted: [],
    demoCount: 0,
    firstDemoDate: null,
    lastDemoDate: null,
    demoStartDate: startKey,
    demoEndDate: fmtUtcDate(endUtc),
    isInDemo,
    daysElapsed: Math.max(0, Math.min(demoDays, diffDays + 1)),
    daysRemaining: isInDemo ? Math.max(1, demoDays - diffDays) : 0,
  }
}

export interface ProratedAddonInfo {
  fullAddonFee: number
  proratedAddonFee: number
  remainingDays: number
  totalCycleDays: number
  switchDate: string
  cycleStartDate: string
  cycleEndDate: string
  nextDueDate: string
  isProrated: boolean
}

export interface TeacherDirectQrInfo {
  methodType: 'upi' | 'bank'
  accountHolderName: string
  upiId: string | null
  qrCodeUrl: string | null
  bankName: string | null
  ifscCode: string | null
}

/**
 * Calculates prorated Smart Tracking add-on fee from switchDate until the end of the teacher's monthly cycle.
 * Example: cycle 10 Oct -> 10 Nov (31 days), switch on 20 Oct (21 remaining days) => round(200 * 21 / 31) = ₹135.
 */
export function computeProratedAddonFee(
  monthlyAddonFee: number,
  billingCycle: BillingCycleInfo,
  switchDate: Date = new Date(),
): ProratedAddonInfo {
  const fullAddonFee = Math.max(0, Math.round(Number(monthlyAddonFee) || 0))
  const parseUtc = (d: string) => {
    const [y, m, day] = d.split('-').map(Number)
    return new Date(Date.UTC(y, m - 1, day)).getTime()
  }
  const startMs = parseUtc(billingCycle.cycleStartDate)
  const nextMs = parseUtc(billingCycle.nextDueDate)
  const switchKey = istDateKey(switchDate)
  const switchMs = parseUtc(switchKey)

  const totalCycleDays = Math.max(1, Math.round((nextMs - startMs) / 86_400_000))
  const rawRemaining = Math.round((nextMs - switchMs) / 86_400_000)
  const remainingDays = Math.max(1, Math.min(totalCycleDays, rawRemaining))
  const isProrated = remainingDays < totalCycleDays
  const proratedAddonFee = isProrated
    ? Math.max(1, Math.round((fullAddonFee * remainingDays) / totalCycleDays))
    : fullAddonFee

  return {
    fullAddonFee,
    proratedAddonFee,
    remainingDays,
    totalCycleDays,
    switchDate: switchKey,
    cycleStartDate: billingCycle.cycleStartDate,
    cycleEndDate: billingCycle.cycleEndDate,
    nextDueDate: billingCycle.nextDueDate,
    isProrated,
  }
}

/** Extracts teacher's primary direct QR / UPI payout details for Normal Study payments. */
export function resolveTeacherDirectQr(teacherProfile: any): TeacherDirectQrInfo | null {
  const settings = teacherProfile?.payoutSettings
  const methods: any[] = Array.isArray(settings?.methods) ? settings.methods : []
  if (methods.length === 0) return null

  const primaryId = settings?.primaryId || null
  const primary = primaryId ? methods.find(m => m?.id === primaryId) : null
  const upiWithQr = methods.find(m => m?.type === 'upi' && m?.qrCodeUrl)
  const anyUpi = methods.find(m => m?.type === 'upi')
  const chosen = (primary?.type === 'upi' ? primary : null) || upiWithQr || anyUpi || primary || methods[0]
  if (!chosen) return null

  return {
    methodType: chosen.type === 'bank' ? 'bank' : 'upi',
    accountHolderName: String(chosen.accountHolderName || teacherProfile?.fullName || teacherProfile?.name || ''),
    upiId: chosen.upiId ? String(chosen.upiId) : null,
    qrCodeUrl: chosen.qrCodeUrl ? String(chosen.qrCodeUrl) : null,
    bankName: chosen.bankName ? String(chosen.bankName) : null,
    ifscCode: chosen.ifscCode ? String(chosen.ifscCode) : null,
  }
}

export interface CancellationWindowInfo {
  canCancelNow: boolean
  windowStartDate: string | null
  windowEndDate: string | null
  daysLeftInWindow: number
  autoRenews: boolean
  message: string
}

export interface SmartTrackingEntitlement {
  enabled: boolean
  trackingMode: 'basic' | 'smart'
  paymentChannel: 'wellfind_online' | 'teacher_direct_qr'
  teacherOffersSmartTracking: boolean
  status: 'normal_study' | 'inactive' | 'active' | 'paused' | 'payment_required' | 'demo_trial'
  baseMonthlyFee: number
  monthlyAddonFee: number
  finalMonthlyFee: number
  smartMonthlyTotal: number
  paidForCurrentCycle: boolean
  billingCycle: BillingCycleInfo
  demoTrial: DemoTrialInfo
  proration: ProratedAddonInfo
  teacherDirectQr: TeacherDirectQrInfo | null
  cancellationWindow: CancellationWindowInfo
  requestedBy: 'none' | 'teacher' | 'parent'
  requestedAt: string | null
  activatedAt: string | null
  switchedAt: string | null
  source: 'advance_payment' | 'demo_trial' | 'student' | 'teacher_optin' | 'normal_study' | 'none'
}

function addDaysIso(isoDate: string, days: number): string {
  const ms = Date.parse(`${isoDate}T00:00:00Z`) + days * 86_400_000
  return new Date(ms).toISOString().slice(0, 10)
}

function fmtShortDate(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`)
  if (Number.isNaN(d.getTime())) return isoDate
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' })
}

export function computeCancellationWindow(
  billingCycle: BillingCycleInfo,
  paidAndActive: boolean,
  now: Date = new Date(),
): CancellationWindowInfo {
  if (!paidAndActive) {
    return {
      canCancelNow: true,
      windowStartDate: null,
      windowEndDate: null,
      daysLeftInWindow: 0,
      autoRenews: false,
      message: 'You can switch to Normal Study anytime before completing Smart Tracking payment.',
    }
  }
  const today = istDateKey(now)
  const windowStartDate = billingCycle.nextDueDate
  const windowEndDate = addDaysIso(windowStartDate, 4) // 5-day inclusive cancel window
  const todayMs = Date.parse(`${today}T00:00:00Z`)
  const startMs = Date.parse(`${windowStartDate}T00:00:00Z`)
  const endMs = Date.parse(`${windowEndDate}T00:00:00Z`)

  if (todayMs < startMs) {
    return {
      canCancelNow: false,
      windowStartDate,
      windowEndDate,
      daysLeftInWindow: 0,
      autoRenews: true,
      message: `Current cycle is paid & non-refundable. Smart Tracking auto-continues every month. You can switch to Normal within 5 days after ${fmtShortDate(windowStartDate)} (${fmtShortDate(windowStartDate)} – ${fmtShortDate(windowEndDate)}).`,
    }
  }
  if (todayMs <= endMs) {
    const daysLeftInWindow = Math.max(1, Math.round((endMs - todayMs) / 86_400_000) + 1)
    return {
      canCancelNow: true,
      windowStartDate,
      windowEndDate,
      daysLeftInWindow,
      autoRenews: true,
      message: `5-day cancel window is open (${daysLeftInWindow} day${daysLeftInWindow > 1 ? 's' : ''} left, until ${fmtShortDate(windowEndDate)}). Switch to Normal now if you don't want to continue Smart Tracking.`,
    }
  }
  return {
    canCancelNow: false,
    windowStartDate,
    windowEndDate,
    daysLeftInWindow: 0,
    autoRenews: true,
    message: `The 5-day cancel window (${fmtShortDate(windowStartDate)} – ${fmtShortDate(windowEndDate)}) has ended. Smart Tracking continues for this cycle.`,
  }
}

/**
 * Per-student Smart Tracking entitlement & payment channel rules:
 * - Normal Study (`trackingMode === 'basic'`): managed directly between parent & teacher via teacher's own QR code (NO Wellfind Razorpay).
 * - Smart Tracking (`trackingMode === 'smart'`): managed online via Wellfind; unlocks when paid online for current cycle (or during free demo trial).
 * - Switching from basic -> smart mid-cycle prorates the extra add-on fee for remaining days until nextDueDate.
 */
export function computeSmartTrackingEntitlement(
  demoRequest: any,
  teacherProfile: any,
  payments?: any[],
  now: Date = new Date(),
): SmartTrackingEntitlement {
  const statusRaw = String(demoRequest?.smartTrackingStatus || 'inactive')
  const monthlyAddonFee = Number(demoRequest?.smartTrackingFee) > 0
    ? Math.round(Number(demoRequest.smartTrackingFee))
    : (Number(teacherProfile?.saasAddonFee) > 0 ? Math.round(Number(teacherProfile.saasAddonFee)) : 200)
  const rawAgreed = Math.max(0, Math.round(Number(demoRequest?.agreedMonthlyFee) || 0))
  const rawBase = Math.max(0, Math.round(Number(demoRequest?.baseMonthlyFee) || 0))

  const explicitMode = demoRequest?.trackingMode === 'smart' || demoRequest?.trackingMode === 'basic'
    ? (demoRequest.trackingMode as 'basic' | 'smart')
    : null
  const trackingMode: 'basic' | 'smart' = explicitMode
    ?? ((Boolean(demoRequest?.smartTrackingEnabled) || statusRaw === 'active') ? 'smart' : 'basic')

  // Always respect the confirmed/agreed deal fee over an older matrix baseMonthlyFee saved at enquiry time.
  const baseMonthlyFee = trackingMode === 'basic'
    ? (rawAgreed > 0 ? rawAgreed : rawBase)
    : (rawBase > 0 && !(rawAgreed > rawBase + monthlyAddonFee)
        ? rawBase
        : (rawAgreed > monthlyAddonFee ? rawAgreed - monthlyAddonFee : (rawAgreed > 0 ? rawAgreed : rawBase)))
  const smartMonthlyTotal = baseMonthlyFee > 0 ? baseMonthlyFee + monthlyAddonFee : monthlyAddonFee
  const finalMonthlyFee = trackingMode === 'smart'
    ? (rawAgreed > baseMonthlyFee ? rawAgreed : smartMonthlyTotal)
    : baseMonthlyFee

  const teacherOffersSmartTracking = demoRequest?.teacherOffersSmartTracking !== false
  const billingCycle = computeBillingCycle(demoRequest?.classStartedAt || null, now)
  const demoTrial = computeDemoTrialInfo(demoRequest, now)
  const proration = computeProratedAddonFee(monthlyAddonFee, billingCycle, now)
  const teacherDirectQr = resolveTeacherDirectQr(teacherProfile)

  const requestedBy: SmartTrackingEntitlement['requestedBy'] =
    demoRequest?.smartTrackingRequestedBy === 'teacher' || demoRequest?.smartTrackingRequestedBy === 'parent'
      ? demoRequest.smartTrackingRequestedBy
      : 'none'
  const requestedAt = demoRequest?.smartTrackingRequestedAt || null
  const activatedAt = demoRequest?.smartTrackingActivatedAt || null
  const switchedAt = demoRequest?.smartTrackingSwitchedAt || null

  const baseFields = {
    trackingMode,
    teacherOffersSmartTracking,
    baseMonthlyFee,
    monthlyAddonFee,
    finalMonthlyFee,
    smartMonthlyTotal,
    billingCycle,
    demoTrial,
    proration,
    teacherDirectQr,
    cancellationWindow: computeCancellationWindow(billingCycle, false, now),
    requestedBy,
    requestedAt,
    activatedAt,
    switchedAt,
  }

  // Normal Study (Basic): direct QR payment to teacher, no Wellfind Razorpay, Smart Tracking off.
  if (trackingMode === 'basic' && statusRaw !== 'paused') {
    return {
      ...baseFields,
      enabled: false,
      paymentChannel: 'teacher_direct_qr',
      status: 'normal_study',
      paidForCurrentCycle: false,
      source: 'normal_study',
    }
  }

  // Explicit per-student pause always disables features.
  if (statusRaw === 'paused') {
    return {
      ...baseFields,
      enabled: false,
      paymentChannel: 'teacher_direct_qr',
      status: 'paused',
      paidForCurrentCycle: false,
      source: 'none',
    }
  }

  // Smart Tracking mode: requires Wellfind online payment for current cycle (or active demo trial).
  if (Array.isArray(payments)) {
    const cycleStartMs = Date.parse(`${billingCycle.cycleStartDate}T00:00:00Z`)
    const nextDueMs = Date.parse(`${billingCycle.nextDueDate}T00:00:00Z`)
    const paidOnline = payments.some((p) => {
      if (!p || p.status !== 'paid' || p.paymentMethod !== 'online') return false
      if (p.monthKey === billingCycle.cycleKey || p.monthKey === billingCycle.cycleStartDate.slice(0, 7)) {
        return true
      }
      const paidMs = p.paidAt ? Date.parse(String(p.paidAt)) : NaN
      return Number.isFinite(paidMs) && paidMs >= cycleStartMs && paidMs < nextDueMs
    })

    if (paidOnline) {
      return {
        ...baseFields,
        cancellationWindow: computeCancellationWindow(billingCycle, true, now),
        enabled: true,
        paymentChannel: 'wellfind_online',
        status: 'active',
        paidForCurrentCycle: true,
        source: 'advance_payment',
      }
    }

    // Mid-cycle switches (smartTrackingSwitchedAt set) always require online advance payment — no free demo unlock.
    const isMidCycleSwitch = Boolean(demoRequest?.smartTrackingSwitchedAt)
    if (demoTrial.isInDemo && !isMidCycleSwitch) {
      return {
        ...baseFields,
        enabled: true,
        paymentChannel: 'wellfind_online',
        status: 'demo_trial',
        paidForCurrentCycle: false,
        source: 'demo_trial',
      }
    }

    return {
      ...baseFields,
      enabled: false,
      paymentChannel: 'wellfind_online',
      status: 'payment_required',
      paidForCurrentCycle: false,
      source: 'none',
    }
  }

  // Legacy/simple call without payment array
  if (demoRequest?.smartTrackingEnabled || statusRaw === 'active' || trackingMode === 'smart') {
    return {
      ...baseFields,
      enabled: true,
      paymentChannel: 'wellfind_online',
      status: 'active',
      paidForCurrentCycle: true,
      source: 'student',
    }
  }

  return {
    ...baseFields,
    enabled: false,
    paymentChannel: 'teacher_direct_qr',
    status: 'normal_study',
    paidForCurrentCycle: false,
    source: 'normal_study',
  }
}

/** Returns a 402 Response when Smart Tracking is not active for this student, or null if allowed. */
export async function requireSmartTrackingActiveAsync(
  payload: Payload,
  access: VerifiedTuitionAccess,
): Promise<Response | null> {
  const paymentsRes = await (payload as any).find({
    collection: 'tuition-fee-payments',
    where: { demoRequest: { equals: Number(access.demoRequest.id) } },
    limit: 60,
    depth: 0,
    overrideAccess: true,
  })
  const ent = computeSmartTrackingEntitlement(access.demoRequest, access.teacherProfile, paymentsRes.docs ?? [])
  if (ent.enabled) return null
  return Response.json(
    {
      error: 'Advance online payment via Wellfind is required to unlock Smart Tracking for this billing cycle.',
      code: 'SMART_TRACKING_PAYMENT_REQUIRED',
      entitlement: ent,
    },
    { status: 402 },
  )
}

/** Returns a 402 Response when Smart Tracking is not active for this student, or null if allowed. */
export function requireSmartTrackingActive(access: VerifiedTuitionAccess): Response | null {
  const ent = computeSmartTrackingEntitlement(access.demoRequest, access.teacherProfile)
  if (ent.enabled) return null
  return Response.json(
    {
      error: 'Advance online payment via Wellfind is required to unlock Smart Tracking for this billing cycle.',
      code: 'SMART_TRACKING_PAYMENT_REQUIRED',
      entitlement: ent,
    },
    { status: 402 },
  )
}

/** ST-10: Builds structured monthly report + WhatsApp-ready share text. */
export function buildMonthlyReportSummary(input: {
  monthKey: string
  studentName: string
  studentClass: string
  teacherName: string
  subject: string
  ledger: ReturnType<typeof computeMonthlyFeeLedger>
  syllabus: ReturnType<typeof computeSyllabusSummary>
  tests: any[]
  weakTopics: ReturnType<typeof computeWeakTopics>
  sessions: any[]
}) {
  const monthTests = (input.tests ?? []).filter(t => String(t?.testDate || '').startsWith(input.monthKey))
  const testAvg = monthTests.length
    ? Math.round((monthTests.reduce((s, t) => s + Number(t.percentage || 0), 0) / monthTests.length) * 10) / 10
    : null
  const monthTopics = (input.sessions ?? [])
    .filter(s => String(s?.sessionDate || '').startsWith(input.monthKey) && s?.status === 'completed' && s?.topicCovered)
    .map(s => String(s.topicCovered))
  const uniqueTopics = [...new Set(monthTopics)].slice(0, 12)
  const latestRemark = (input.sessions ?? [])
    .find(s => String(s?.sessionDate || '').startsWith(input.monthKey) && s?.teacherRemarks)?.teacherRemarks || ''

  const lines = [
    `*Wellfind Academic — Monthly Progress Report*`,
    `Month: ${input.monthKey}`,
    `Student: ${input.studentName}${input.studentClass ? ` (${input.studentClass})` : ''}`,
    `Tutor: ${input.teacherName}${input.subject ? ` · ${input.subject}` : ''}`,
    ``,
    `*Attendance:* ${input.ledger.confirmedClasses}/${input.ledger.expectedClasses} classes (${input.ledger.attendancePercent}%)`,
    `*Syllabus:* ${input.syllabus.completionPercent}% completed (${input.syllabus.completed}/${input.syllabus.total} chapters)`,
    `*Tests:* ${monthTests.length > 0 ? `${monthTests.length} taken · Avg ${testAvg}%` : 'No tests logged this month'}`,
    ...(uniqueTopics.length ? [`*Topics Covered:* ${uniqueTopics.slice(0, 6).join(', ')}`] : []),
    ...(input.weakTopics.length ? [`*Revision Needed:* ${input.weakTopics.slice(0, 3).map(w => `${w.chapterTitle} (${w.percentage}%)`).join(', ')}`] : []),
    `*Fee Status:* ₹${input.ledger.totalPaid.toLocaleString('en-IN')} paid / ₹${input.ledger.agreedMonthlyFee.toLocaleString('en-IN')} (${input.ledger.paymentStatus.toUpperCase()})`,
    ...(latestRemark ? [`*Remarks:* ${latestRemark}`] : []),
    ``,
    `Tracked via Wellfind Smart Tracking`,
  ]

  return {
    monthKey: input.monthKey,
    studentName: input.studentName,
    studentClass: input.studentClass,
    teacherName: input.teacherName,
    subject: input.subject,
    attendance: {
      confirmedClasses: input.ledger.confirmedClasses,
      expectedClasses: input.ledger.expectedClasses,
      percent: input.ledger.attendancePercent,
    },
    syllabus: input.syllabus,
    testsCount: monthTests.length,
    testAverage: testAvg,
    topicsCovered: uniqueTopics,
    weakTopics: input.weakTopics.slice(0, 5),
    fee: {
      agreedMonthlyFee: input.ledger.agreedMonthlyFee,
      totalPaid: input.ledger.totalPaid,
      balanceDue: input.ledger.balanceDue,
      status: input.ledger.paymentStatus,
    },
    teacherRemark: String(latestRemark),
    shareText: lines.join('\n'),
  }
}
