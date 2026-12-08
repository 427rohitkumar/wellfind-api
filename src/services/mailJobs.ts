import type { Payload } from 'payload'
import { getMailConfig } from '@/lib/mail/config'
import { sendTemplatedEmail } from '@/services/mailService'

const DAY = 86_400_000

export interface JobResult {
  job: string
  considered: number
  sent: number
  skipped: number
  failed: number
  duplicates: number
  details: string[]
}

const emptyResult = (job: string): JobResult => ({ job, considered: 0, sent: 0, skipped: 0, failed: 0, duplicates: 0, details: [] })

function tally(result: JobResult, status: string) {
  if (status === 'sent') result.sent += 1
  else if (status === 'duplicate') result.duplicates += 1
  else if (status === 'skipped') result.skipped += 1
  else result.failed += 1
}

/**
 * Reminds teachers whose registration is about to expire (default 30 and 7 days before)
 * and once when it has expired. Each reminder is sent at most once per expiry date.
 */
export async function runRegistrationExpiryJob(payload: Payload): Promise<JobResult> {
  const cfg = getMailConfig()
  const result = emptyResult('registration_expiry')
  const horizon = Math.max(...cfg.expiryReminderDays, 0)
  const now = Date.now()

  const profiles = await (payload as any).find({
    collection: 'teacher-profiles',
    where: { 'registrationFee.expiresAt': { less_than: new Date(now + horizon * DAY).toISOString() } },
    limit: 500,
    depth: 0,
    overrideAccess: true,
  })

  for (const profile of profiles.docs as Record<string, any>[]) {
    const expiresAt = profile.registrationFee?.expiresAt
    if (!expiresAt || !profile.email) continue
    result.considered += 1
    const msLeft = new Date(expiresAt).getTime() - now
    const daysLeft = Math.ceil(msLeft / DAY)
    const expired = msLeft <= 0
    // The tightest reminder window that applies (e.g. 7 days beats 30 days).
    const window = expired ? 0 : [...cfg.expiryReminderDays].sort((a, b) => a - b).find((d) => daysLeft <= d)
    if (window === undefined) continue

    const outcome = await sendTemplatedEmail({
      payload,
      template: 'teacher_registration_expiry',
      to: profile.email,
      toName: profile.name,
      data: { name: profile.name, expiresAt, daysLeft: Math.max(daysLeft, 0), expired, renewalAmount: cfg.registrationFeeAmount },
      relatedType: 'teacher-profile',
      relatedId: profile.id,
      dedupeKey: `expiry:${profile.id}:${String(expiresAt).slice(0, 10)}:${window}`,
    })
    tally(result, outcome.status)
    if (outcome.error && outcome.status !== 'duplicate') result.details.push(`${profile.email}: ${outcome.error}`)
  }
  return result
}

/**
 * Sends each teacher their payout summary for a month (`YYYY-MM`) from the commercial terms
 * of their live allocations. Triggered by an admin, never automatically, because it states amounts.
 */
export async function runMonthlyPayoutJob(payload: Payload, month: string): Promise<JobResult> {
  const result = emptyResult('monthly_payout')
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    result.details.push('Month must look like 2026-11.')
    return result
  }
  const monthLabel = new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })

  const allocations = await (payload as any).find({
    collection: 'teacher-allocations',
    where: { status: { in: ['accepted', 'active'] } },
    limit: 1000,
    depth: 1,
    overrideAccess: true,
  })

  const byTeacher = new Map<number | string, { teacher: Record<string, any>; lines: { student: string; subject: string; amount: number }[] }>()
  for (const a of allocations.docs as Record<string, any>[]) {
    if (typeof a.teacher !== 'object' || typeof a.student !== 'object') continue
    if (typeof a.teacherPayout !== 'number') continue
    const entry = byTeacher.get(a.teacher.id) ?? { teacher: a.teacher, lines: [] as { student: string; subject: string; amount: number }[] }
    entry.lines.push({ student: a.student.name, subject: a.subject, amount: a.teacherPayout })
    byTeacher.set(a.teacher.id, entry)
  }

  for (const { teacher, lines } of byTeacher.values()) {
    result.considered += 1
    if (!teacher.email) {
      result.skipped += 1
      result.details.push(`${teacher.name}: no email on file`)
      continue
    }
    const outcome = await sendTemplatedEmail({
      payload,
      template: 'teacher_monthly_payment',
      to: teacher.email,
      toName: teacher.name,
      data: { name: teacher.name, monthLabel, lines, total: lines.reduce((s, l) => s + l.amount, 0) },
      relatedType: 'teacher-profile',
      relatedId: teacher.id,
      dedupeKey: `payout:${month}:${teacher.id}`,
    })
    tally(result, outcome.status)
    if (outcome.error && outcome.status !== 'duplicate') result.details.push(`${teacher.email}: ${outcome.error}`)
  }
  return result
}

/**
 * Sends monthly tuition fee reminders to parents of live allocations that have not paid for `month` (`YYYY-MM`).
 * Deduplicated once per allocation + billing month.
 */
export async function runTuitionFeeReminderJob(
  payload: Payload,
  month: string,
  publicBaseUrl?: string,
): Promise<JobResult> {
  const result = emptyResult('tuition_fee_reminder')
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    result.details.push('Month must look like 2026-11.')
    return result
  }

  const { createTuitionPaymentLink, formatInvoiceNumber } = await import('@/services/tuitionPaymentService')
  const { getTestRecordSets } = await import('@/services/finance/testRecordFilter')
  const { extractRelationId } = await import('@/lib/studentValidation')

  const [allocRes, paidRes, testSets] = await Promise.all([
    (payload as any).find({
      collection: 'teacher-allocations',
      where: { status: { in: ['assigned', 'accepted', 'active'] } },
      limit: 1000,
      depth: 1,
      overrideAccess: true,
    }),
    (payload as any).find({
      collection: 'payments',
      where: {
        and: [
          { category: { equals: 'tuition_fee' } },
          { billingMonth: { equals: month } },
          { status: { equals: 'paid' } },
        ],
      },
      limit: 1000,
      depth: 0,
      overrideAccess: true,
    }),
    getTestRecordSets(payload),
  ])

  const paidAllocIds = new Set<number>(
    (paidRes.docs as Record<string, any>[])
      .map((p) => Number(extractRelationId(p.allocation)))
      .filter((id) => Number.isFinite(id) && id > 0),
  )

  const monthLabel = new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
  const baseUrl = (publicBaseUrl || process.env.NEXT_PUBLIC_SITE_URL || 'https://wellfindacademic.com').replace(/\/+$/, '')

  for (const alloc of allocRes.docs as Record<string, any>[]) {
    if (testSets.testAllocationIds.has(Number(alloc.id))) continue
    if (paidAllocIds.has(Number(alloc.id))) continue
    if (typeof alloc.monthlyFee !== 'number' || alloc.monthlyFee <= 0) continue

    const student = (typeof alloc.student === 'object' ? alloc.student : {}) as Record<string, any>
    result.considered += 1
    if (!student.parentEmail) {
      result.skipped += 1
      result.details.push(`${student.name || `Allocation #${alloc.id}`}: no parentEmail on file`)
      continue
    }

    const link = await createTuitionPaymentLink(
      payload,
      Number(alloc.id),
      { billingMonth: month, sendEmail: false },
      { id: 0, email: 'cron@wellfindacademic.com', role: 'super_admin' } as any,
      baseUrl,
    ).catch(() => null)
    if (!link) {
      result.failed += 1
      continue
    }

    const outcome = await sendTemplatedEmail({
      payload,
      template: 'tuition_fee_reminder',
      to: student.parentEmail,
      toName: student.parentName || student.name,
      data: {
        name: student.parentName || student.name || 'Parent',
        studentName: student.name || 'Student',
        subject: alloc.subject || 'Home Tuition',
        month: monthLabel,
        amount: `₹${Number(alloc.monthlyFee).toLocaleString('en-IN')}`,
        invoiceNumber: formatInvoiceNumber(alloc.id, month),
        paymentUrl: link.paymentUrl,
      },
      relatedType: 'teacher-allocation',
      relatedId: alloc.id,
      dedupeKey: `tuition_reminder:${month}:${alloc.id}`,
    })
    tally(result, outcome.status)
    if (outcome.error && outcome.status !== 'duplicate') result.details.push(`${student.parentEmail}: ${outcome.error}`)
  }

  return result
}
