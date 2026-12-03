import { createHash } from 'node:crypto'
import type { Payload } from 'payload'
import type { AuthUserRecord } from '@/lib/api'
import { getRazorpayConfig } from '@/lib/razorpay'
import { extractRelationId } from '@/lib/studentValidation'
import { ServiceError } from '@/services/studentService'
import { findTeacherProfileForUser } from '@/services/teacherAllocationService'
import { postLedgerEntry, postReversalEntry } from '@/services/finance/ledgerService'
import { toPaise } from '@/services/finance/money'

/**
 * Monthly teacher payouts. Every month an allocation was running creates one "due" row
 * (the teacher's share from the allocation); a teacher-payouts record marks it paid.
 */

const ENDED = ['completed', 'cancelled']
const bad = (field: string, message: string) => new ServiceError(message, 400, [{ field, message }])
const isMonth = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v)
const monthOf = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`

/** Months an allocation was teaching: from the month it was accepted/allocated to the month it ended (or now). */
function monthsFor(a: Record<string, any>): string[] {
  const start = new Date(a.allocatedAt)
  if (Number.isNaN(start.getTime())) return []
  let end = new Date()
  if (ENDED.includes(a.status)) {
    const h = (Array.isArray(a.statusHistory) ? a.statusHistory : []).filter((x: any) => ENDED.includes(x.toStatus)).pop()
    const t = h?.changedAt ? new Date(h.changedAt) : null
    if (t && !Number.isNaN(t.getTime())) end = t
  }
  const out: string[] = []
  const cur = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1))
  const last = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), 1))
  while (cur <= last && out.length < 36) {
    out.push(monthOf(cur))
    cur.setUTCMonth(cur.getUTCMonth() + 1)
  }
  return out
}

const BILLABLE = ['accepted', 'active', 'completed', 'cancelled']

async function allocationsFor(payload: Payload, where: Record<string, any>) {
  const res = await (payload as any).find({
    collection: 'teacher-allocations',
    where: { and: [{ status: { in: BILLABLE } }, where] },
    limit: 500,
    depth: 1,
    overrideAccess: true,
  })
  return res.docs as Record<string, any>[]
}

async function paidFor(payload: Payload, allocationIds: number[]) {
  if (allocationIds.length === 0) return new Map<string, Record<string, any>>()
  const res = await (payload as any).find({ collection: 'teacher-payouts', where: { allocation: { in: allocationIds } }, limit: 2000, depth: 0, overrideAccess: true })
  const map = new Map<string, Record<string, any>>()
  for (const p of res.docs as Record<string, any>[]) map.set(`${extractRelationId(p.allocation)}|${p.month}`, p)
  return map
}

function computeRegFeeRecovery(regFee: Record<string, any> | null | undefined) {
  const status = String(regFee?.status || 'pending')
  const isTestModePayment = Boolean(regFee?.isTestModePayment)
  const amount = typeof regFee?.amount === 'number' ? regFee.amount : 1000
  const deductedAmount = typeof regFee?.deductedAmount === 'number' ? regFee.deductedAmount : 0
  const recoveryMode =
    isTestModePayment && deductedAmount === 0
      ? 'deduct_from_first_payout'
      : String(regFee?.recoveryMode || 'none')
  const remainingToDeduct =
    ((status === 'waived' && recoveryMode === 'deduct_from_first_payout') || isTestModePayment) &&
    deductedAmount === 0
      ? Math.max(0, amount - deductedAmount)
      : 0
  return {
    status,
    recoveryMode,
    isTestModePayment,
    amount,
    deductedAmount,
    remainingToDeduct,
    deductedAt: regFee?.deductedAt ?? null,
    expiresAt: regFee?.expiresAt ?? null,
  }
}

function computeCycleForMonth(startIso: string | null | undefined, monthKey: string) {
  const [y, m] = monthKey.split('-').map(Number)
  const base = startIso ? new Date(startIso) : new Date(Date.UTC(y, m - 1, 1))
  const anchorDay = Number.isNaN(base.getTime()) ? 1 : base.getUTCDate()

  const lastDayOfStart = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const startDay = Math.min(anchorDay, lastDayOfStart)
  const cycleStart = new Date(Date.UTC(y, m - 1, startDay))

  const nextY = m === 12 ? y + 1 : y
  const nextM = m === 12 ? 1 : m + 1
  const lastDayOfEnd = new Date(Date.UTC(nextY, nextM, 0)).getUTCDate()
  const endDay = Math.min(anchorDay, lastDayOfEnd)
  const cycleEnd = new Date(Date.UTC(nextY, nextM - 1, endDay))

  return {
    cycleStart: cycleStart.toISOString(),
    cycleEnd: cycleEnd.toISOString(),
    payoutReleaseDate: cycleEnd.toISOString(),
    cycleCompleted: Date.now() >= cycleEnd.getTime(),
  }
}

function buildRows(
  allocs: Record<string, any>[],
  paid: Map<string, Record<string, any>>,
  onlyMonth?: string,
  teacherPayoutsMap?: Map<number, any>,
  teacherRegFeeMap?: Map<number, any>,
) {
  const rows: Record<string, any>[] = []
  for (const a of allocs) {
    const teacher = a.teacher && typeof a.teacher === 'object' ? a.teacher : null
    const student = a.student && typeof a.student === 'object' ? a.student : null
    const teacherId = teacher?.id ?? extractRelationId(a.teacher)
    const payoutSettings = (teacherId && teacherPayoutsMap?.get(teacherId)) || teacher?.payoutSettings || null
    const regFee = (teacherId && teacherRegFeeMap?.get(Number(teacherId))) || teacher?.registrationFee || null

    for (const m of monthsFor(a)) {
      if (onlyMonth && m !== onlyMonth) continue
      const p = paid.get(`${a.id}|${m}`)
      const cycle = computeCycleForMonth(a.effectiveStartDate || a.allocatedAt || a.createdAt, m)
      rows.push({
        allocationId: a.id,
        teacherId,
        teacherName: teacher?.name ?? null,
        teacherMobile: teacher?.mobile ?? null,
        teacherEmail: teacher?.email ?? null,
        teacherPayoutSettings: payoutSettings,
        registrationFeeRecovery: computeRegFeeRecovery(regFee),
        studentName: student?.name ?? null,
        studentClass: student?.studentClass ?? null,
        subject: a.subject,
        month: m,
        joiningDate: a.effectiveStartDate || a.allocatedAt || a.createdAt || null,
        cycleStart: cycle.cycleStart,
        cycleEnd: cycle.cycleEnd,
        payoutReleaseDate: cycle.payoutReleaseDate,
        cycleCompleted: cycle.cycleCompleted,
        due: typeof a.teacherPayout === 'number' ? a.teacherPayout : null,
        status: p ? 'paid' : 'pending',
        payoutId: p?.id ?? null,
        amount: p ? p.amount : null,
        paidAt: p?.paidAt ?? null,
        reference: p?.reference ?? null,
        note: p?.note ?? null,
        paymentMethod: p?.paymentMethod ?? 'upi',
        payoutDetails: p?.payoutDetails ?? null,
        utr: p?.utr ?? null,
        razorpayPayoutId: p?.razorpayPayoutId ?? null,
      })
    }
  }
  return rows.sort((x, y) => (y.month as string).localeCompare(x.month as string) || String(x.studentName).localeCompare(String(y.studentName)))
}

const totals = (rows: Record<string, any>[]) => ({
  received: rows.filter((r) => r.status === 'paid').reduce((n, r) => n + (r.amount || 0), 0),
  pending: rows.filter((r) => r.status === 'pending').reduce((n, r) => n + (r.due || 0), 0),
  paidCount: rows.filter((r) => r.status === 'paid').length,
  pendingCount: rows.filter((r) => r.status === 'pending').length,
})

function computeTestEarningPaise(doc: Record<string, any>): number {
  if (typeof doc.testerPayoutPaise === 'number' && Number.isFinite(doc.testerPayoutPaise)) {
    return Math.max(0, doc.testerPayoutPaise)
  }
  const mode = doc.mode === 'physical' ? 'physical' : 'digital'
  const fee = Number(doc.fee ?? (mode === 'physical' ? 99 : 49))
  const pct = typeof doc.testerSharePercent === 'number' ? doc.testerSharePercent : (mode === 'physical' ? 80 : 20)
  return Math.round((fee * 100 * pct) / 100)
}

export async function getTeacherTestEarnings(payload: Payload, userId: number) {
  const res = await (payload as any).find({
    collection: 'enquiry-tests',
    where: {
      and: [
        { tester: { equals: userId } },
        { status: { equals: 'report_ready' } },
      ],
    },
    sort: '-conductedAt,-updatedAt',
    limit: 200,
    depth: 1,
    overrideAccess: true,
  })
  const docs = (res.docs || []) as Record<string, any>[]
  let pendingPaise = 0
  let paidPaise = 0
  let onlinePendingPaise = 0
  let physicalPendingPaise = 0
  let pendingCount = 0
  let paidCount = 0

  const items = docs.map((d) => {
    const earningPaise = computeTestEarningPaise(d)
    const earning = Number((earningPaise / 100).toFixed(2))
    const payoutStatus = d.testerPayoutStatus === 'paid' ? 'paid' : d.testerPayoutStatus === 'cancelled' ? 'cancelled' : 'pending'
    const mode = d.mode === 'physical' ? 'physical' : 'digital'
    if (payoutStatus === 'paid') {
      paidPaise += earningPaise
      paidCount += 1
    } else if (payoutStatus === 'pending') {
      pendingPaise += earningPaise
      pendingCount += 1
      if (mode === 'physical') physicalPendingPaise += earningPaise
      else onlinePendingPaise += earningPaise
    }
    const enquiry = d.studentEnquiry && typeof d.studentEnquiry === 'object' ? d.studentEnquiry : null
    return {
      id: d.id,
      mode,
      studentName: enquiry?.name ?? null,
      studentClass: enquiry?.studentClass ?? null,
      fee: Number(d.fee ?? (mode === 'physical' ? 99 : 49)),
      sharePercent: typeof d.testerSharePercent === 'number' ? d.testerSharePercent : (mode === 'physical' ? 80 : 20),
      earning,
      payoutStatus,
      completedAt: d.report?.reportedAt || d.conductedAt || d.updatedAt || null,
      paidAt: d.testerPayoutPaidAt ?? null,
      reference: d.testerPayoutReference ?? null,
    }
  })

  return {
    pendingAmount: Number((pendingPaise / 100).toFixed(2)),
    paidAmount: Number((paidPaise / 100).toFixed(2)),
    onlinePendingAmount: Number((onlinePendingPaise / 100).toFixed(2)),
    physicalPendingAmount: Number((physicalPendingPaise / 100).toFixed(2)),
    pendingCount,
    paidCount,
    items,
  }
}

/** The signed-in teacher's own payout history. */
export async function teacherPayoutLedger(payload: Payload, user: AuthUserRecord) {
  const profile = await findTeacherProfileForUser(payload, user.id)
  if (!profile) throw new ServiceError('No teacher profile is linked to this account.', 403)
  const allocs = await allocationsFor(payload, { teacher: { equals: profile.id } })
  const paid = await paidFor(payload, allocs.map((a) => a.id))
  const rows = buildRows(allocs, paid).map(({ teacherId, teacherName, ...r }) => { void teacherId; void teacherName; return r })
  const testEarnings = await getTeacherTestEarnings(payload, user.id)
  return { rows, totals: totals(rows), testEarnings }
}

/** Finance view: every teacher's payouts, optionally for one month, with database-backed payout settings. */
export async function adminPayoutLedger(payload: Payload, sp: URLSearchParams) {
  const month = sp.get('month')
  if (month && !isMonth(month)) throw bad('month', 'month must be YYYY-MM.')
  const teacher = Number(sp.get('teacher'))
  const allocs = await allocationsFor(payload, Number.isInteger(teacher) && teacher > 0 ? { teacher: { equals: teacher } } : {})
  const paid = await paidFor(payload, allocs.map((a) => a.id))

  // Collect teacher ids to ensure payoutSettings are fully resolved from DB
  const rawTeacherIds = allocs.map((a) => a.teacher?.id ?? extractRelationId(a.teacher)).filter(Boolean) as number[]
  const teacherIds = [...new Set(rawTeacherIds)]
  const teacherPayoutsMap = new Map<number, any>()
  const teacherRegFeeMap = new Map<number, any>()
  const teacherUserMap = new Map<number, number>()

  if (teacherIds.length > 0) {
    // 1. Fetch TeacherProfiles
    const tProfiles = await (payload as any).find({
      collection: 'teacher-profiles',
      where: { id: { in: teacherIds } },
      limit: teacherIds.length,
      depth: 0,
      overrideAccess: true,
    })
    for (const tp of tProfiles.docs as Record<string, any>[]) {
      if (tp.payoutSettings) teacherPayoutsMap.set(tp.id, tp.payoutSettings)
      if (tp.registrationFee) teacherRegFeeMap.set(tp.id, tp.registrationFee)
      const uid = extractRelationId(tp.user)
      if (uid) teacherUserMap.set(tp.id, Number(uid))
    }

    // 2. For teachers without payoutSettings or registrationFee, query TeacherEnquiries
    const missing = teacherIds.filter((id) => !teacherPayoutsMap.has(id) || !teacherRegFeeMap.has(id))
    if (missing.length > 0) {
      const tEnqs = await (payload as any).find({
        collection: 'teacher-enquiries',
        where: { teacherProfile: { in: missing } },
        limit: missing.length,
        depth: 0,
        overrideAccess: true,
      })
      for (const te of tEnqs.docs as Record<string, any>[]) {
        const profId = extractRelationId(te.teacherProfile)
        if (profId && te.payoutSettings && !teacherPayoutsMap.has(Number(profId))) {
          teacherPayoutsMap.set(Number(profId), te.payoutSettings)
        }
        if (profId && te.registrationFee && !teacherRegFeeMap.has(Number(profId))) {
          teacherRegFeeMap.set(Number(profId), te.registrationFee)
        }
      }
    }
  }

  const pendingTestByUser = new Map<number, { amount: number; count: number }>()
  const userIds = [...new Set([...teacherUserMap.values()])]
  if (userIds.length > 0) {
    const tTests = await (payload as any).find({
      collection: 'enquiry-tests',
      where: {
        and: [
          { tester: { in: userIds } },
          { status: { equals: 'report_ready' } },
          { testerPayoutStatus: { not_in: ['paid', 'cancelled'] } },
        ],
      },
      limit: 500,
      depth: 0,
      overrideAccess: true,
    })
    for (const td of (tTests.docs || []) as Record<string, any>[]) {
      const uid = Number(extractRelationId(td.tester))
      if (!uid) continue
      const cur = pendingTestByUser.get(uid) || { amount: 0, count: 0 }
      cur.amount = Number((cur.amount + computeTestEarningPaise(td) / 100).toFixed(2))
      cur.count += 1
      pendingTestByUser.set(uid, cur)
    }
  }

  const rows = buildRows(allocs, paid, month || undefined, teacherPayoutsMap, teacherRegFeeMap).map((r) => {
    const uid = r.teacherId ? teacherUserMap.get(Number(r.teacherId)) : undefined
    const te = uid ? pendingTestByUser.get(uid) : undefined
    return {
      ...r,
      pendingTestEarnings: r.status === 'pending' && te ? te.amount : 0,
      pendingTestCount: r.status === 'pending' && te ? te.count : 0,
    }
  })
  return { rows, totals: totals(rows) }
}

export async function getTeacherPayoutSettingsById(payload: Payload, teacherId: number) {
  const tp = (await (payload as any).findByID({
    collection: 'teacher-profiles',
    id: teacherId,
    depth: 0,
    disableErrors: true,
    overrideAccess: true,
  })) as Record<string, any> | null

  if (tp?.payoutSettings) return tp.payoutSettings

  // Fallback to enquiry
  const enqRes = await (payload as any).find({
    collection: 'teacher-enquiries',
    where: { teacherProfile: { equals: teacherId } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const enq = enqRes.docs[0] as Record<string, any> | undefined
  if (enq?.payoutSettings) return enq.payoutSettings

  return { methods: [], primaryId: null }
}

/**
 * What an automatic payout may send: the allocation's monthly payout, to a UPI ID saved on the teacher.
 * The request only confirms what the finance user saw; the returned values come from the database.
 */
async function savedPayoutTarget(payload: Payload, allocation: Record<string, any>, upiId: string, amount: number) {
  const due = allocation.teacherPayout
  if (typeof due !== 'number' || !(due > 0)) {
    throw new ServiceError('This allocation has no payout amount set. Record the payment manually.', 409)
  }
  if (Math.round(amount * 100) !== Math.round(due * 100)) {
    throw new ServiceError(`Automatic payout sends only the amount due (₹${due}). Record any other amount manually.`, 409)
  }
  const settings = (await getTeacherPayoutSettingsById(payload, Number(extractRelationId(allocation.teacher)))) as Record<string, any>
  const methods = Array.isArray(settings.methods) && settings.methods.length > 0 ? settings.methods : [settings]
  const saved = methods
    .map((m: any) => (typeof m?.upiId === 'string' ? m.upiId.trim() : ''))
    .find((id: string) => id !== '' && id.toLowerCase() === upiId.toLowerCase())
  if (!saved) {
    throw new ServiceError("This UPI ID is not saved in the teacher's payout details. Nothing was sent. Reopen the payment and check the teacher's details.", 409)
  }
  return { upiId: saved as string, amount: due }
}

/** The allocation behind an unpaid student-month; throws when that month cannot be paid. */
async function findPayableAllocation(payload: Payload, allocationId: number, month: unknown) {
  if (!Number.isInteger(allocationId) || allocationId <= 0) throw bad('allocationId', 'allocationId is required.')
  if (!isMonth(month)) throw bad('month', 'month must be YYYY-MM.')
  const a = (await (payload as any).findByID({ collection: 'teacher-allocations', id: allocationId, depth: 0, disableErrors: true, overrideAccess: true })) as Record<string, any> | null
  if (!a) throw new ServiceError('Allocation not found.', 404)
  if (!monthsFor(a).includes(month)) throw new ServiceError('The student was not allocated to this teacher in that month.', 409)
  const dup = await (payload as any).find({ collection: 'teacher-payouts', where: { and: [{ allocation: { equals: allocationId } }, { month: { equals: month } }] }, limit: 1, depth: 0, overrideAccess: true })
  if (dup.docs.length > 0) throw new ServiceError('This month is already marked as paid for this student.', 409)
  return { allocation: a, month }
}

export async function recordPayout(
  payload: Payload,
  admin: AuthUserRecord | null,
  body: Record<string, unknown>,
  opts?: { skipRazorpayCheck?: boolean },
) {
  const allocationId = Number(body.allocationId)
  const { allocation: a, month } = await findPayableAllocation(payload, allocationId, body.month)
  if (!opts?.skipRazorpayCheck) {
    const cfg = getRazorpayConfig()
    const accountNumber = process.env.RAZORPAY_ACCOUNT_NUMBER?.trim()
    if (cfg.configured && accountNumber) {
      const referenceId = `PO_${allocationId}_${month.replace('-', '')}`
      const { lookup, earlier } = await lookupRazorpayPayouts(referenceId, accountNumber, cfg.keyId!, cfg.keySecret!)
      if (!lookup.ok || !Array.isArray(lookup.data?.items)) {
        throw new ServiceError('Could not verify with Razorpay whether an automatic payout is already in progress. Try again before recording manually.', 503)
      }
      const live = earlier.find((p) => !NOT_PAID.includes(p.status))
      if (live) {
        const state = live.status === 'processed' ? 'already processed' : `in progress (${live.status})`
        throw new ServiceError(`A Razorpay payout is ${state} for this month. Do not record a manual payment.`, 409)
      }
    }
  }
  const teacherProfileId = Number(extractRelationId(a.teacher))
  const deductRequested = Boolean(body.deductRegistrationFee)
  const includeTestEarnings = body.includeTestEarnings !== false
  let regDeducted = 0
  let teacherProfileDoc: Record<string, any> | null = null
  let teacherEnquiryDoc: Record<string, any> | null = null

  if (teacherProfileId) {
    teacherProfileDoc = (await (payload as any).findByID({
      collection: 'teacher-profiles',
      id: teacherProfileId,
      depth: 0,
      disableErrors: true,
      overrideAccess: true,
    })) as Record<string, any> | null
    if (deductRequested) {
      const enqId = extractRelationId(teacherProfileDoc?.teacherEnquiry)
      if (enqId) {
        teacherEnquiryDoc = (await (payload as any).findByID({
          collection: 'teacher-enquiries',
          id: enqId,
          depth: 0,
          disableErrors: true,
          overrideAccess: true,
        })) as Record<string, any> | null
      }
      const recovery = computeRegFeeRecovery(teacherProfileDoc?.registrationFee || teacherEnquiryDoc?.registrationFee)
      if (recovery.remainingToDeduct > 0 && typeof a.teacherPayout === 'number' && a.teacherPayout > 0) {
        regDeducted = Math.min(recovery.remainingToDeduct, a.teacherPayout)
      }
    }
  }

  const teacherUserId = Number(extractRelationId(teacherProfileDoc?.user))
  let pendingTestDocs: Record<string, any>[] = []
  let pendingTestRupees = 0
  if (includeTestEarnings && teacherUserId) {
    const tRes = await (payload as any).find({
      collection: 'enquiry-tests',
      where: {
        and: [
          { tester: { equals: teacherUserId } },
          { status: { equals: 'report_ready' } },
          { testerPayoutStatus: { not_in: ['paid', 'cancelled'] } },
        ],
      },
      limit: 200,
      depth: 0,
      overrideAccess: true,
    })
    pendingTestDocs = (tRes.docs || []) as Record<string, any>[]
    const paiseSum = pendingTestDocs.reduce((sum, td) => sum + computeTestEarningPaise(td), 0)
    pendingTestRupees = Number((paiseSum / 100).toFixed(2))
  }

  const baseDue = typeof a.teacherPayout === 'number' ? Math.max(0, a.teacherPayout - regDeducted) : a.teacherPayout
  const defaultDue = typeof baseDue === 'number' ? Number((baseDue + pendingTestRupees).toFixed(2)) : baseDue
  const amount = body.amount === undefined || body.amount === null || body.amount === '' ? defaultDue : Number(body.amount)
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0) throw bad('amount', 'Enter a valid amount (the allocation has no payout set).')
  const paidAt = body.paidAt ? new Date(String(body.paidAt)) : new Date()
  if (Number.isNaN(paidAt.getTime())) throw bad('paidAt', 'Invalid date.')
  const text = (k: string, max: number) => (typeof body[k] === 'string' ? (body[k] as string).trim().slice(0, max) : undefined)
  const rawNote = text('note', 300)
  const noteParts = [rawNote]
  if (regDeducted > 0) noteParts.push(`1-yr reg fee ₹${regDeducted} deducted`)
  if (pendingTestRupees > 0) noteParts.push(`+${pendingTestDocs.length} test(s) ₹${pendingTestRupees}`)
  const finalNote = noteParts.filter(Boolean).join(' · ').slice(0, 300) || undefined

  const created = await (payload as any).create({
    collection: 'teacher-payouts',
    data: {
      allocation: allocationId,
      teacher: extractRelationId(a.teacher),
      month,
      amount,
      paidAt: paidAt.toISOString(),
      reference: text('reference', 120),
      note: finalNote,
      paymentMethod: (body.paymentMethod as string) || 'upi',
      payoutDetails: body.payoutDetails || null,
      utr: text('utr', 120) || text('reference', 120),
      razorpayPayoutId: text('razorpayPayoutId', 120),
      status: 'paid',
      ...(admin ? { recordedBy: admin.id } : {}),
    },
    overrideAccess: true,
  })

  // Settle any completed test earnings included in this payout so teacher pending test balance resets to ₹0.
  if (pendingTestDocs.length > 0) {
    const testRef = text('reference', 120) || text('utr', 120) || `PO_${created.id}`
    const paidIso = paidAt.toISOString()
    for (const td of pendingTestDocs) {
      await (payload as any).update({
        collection: 'enquiry-tests',
        id: td.id,
        data: {
          testerPayoutStatus: 'paid',
          testerPayoutPaidAt: paidIso,
          testerPayoutReference: testRef,
        },
        overrideAccess: true,
      })
    }
  }

  // If annual registration fee was deducted from this payout, settle it on Profile & Enquiry (valid 1 year).
  if (regDeducted > 0 && teacherProfileId) {
    const baseFee = (teacherProfileDoc?.registrationFee || teacherEnquiryDoc?.registrationFee || {}) as Record<string, any>
    const totalFee = typeof baseFee.amount === 'number' ? baseFee.amount : 1000
    const nextDeducted = (typeof baseFee.deductedAmount === 'number' ? baseFee.deductedAmount : 0) + regDeducted
    const settled = nextDeducted >= totalFee
    const paidIso = paidAt.toISOString()
    const expiresAtIso = new Date(paidAt.getTime() + 365 * 86_400_000).toISOString()

    if (teacherProfileDoc) {
      await (payload as any).update({
        collection: 'teacher-profiles',
        id: teacherProfileDoc.id,
        data: {
          registrationFee: {
            ...baseFee,
            deductedAmount: nextDeducted,
            deductedAt: paidIso,
            deductedFromPayoutId: created.id,
            ...(settled
              ? {
                  status: 'paid',
                  isTestModePayment: false,
                  paymentDate: paidIso.slice(0, 10),
                  expiresAt: expiresAtIso,
                  transactionRef: `DEDUCTED-PAYOUT-${created.id}`,
                }
              : {}),
          },
        },
        overrideAccess: true,
      }).catch(() => undefined)
    }

    if (teacherEnquiryDoc) {
      const enqFee = (teacherEnquiryDoc.registrationFee || {}) as Record<string, any>
      await (payload as any).update({
        collection: 'teacher-enquiries',
        id: teacherEnquiryDoc.id,
        data: {
          registrationFee: {
            ...enqFee,
            deductedAmount: nextDeducted,
            deductedAt: paidIso,
            deductedFromPayoutId: created.id,
            ...(settled
              ? {
                  status: 'paid',
                  isTestModePayment: false,
                  paymentMethod: 'other',
                  paymentDate: paidIso,
                  expiresAt: expiresAtIso,
                  transactionRef: `DEDUCTED-PAYOUT-${created.id}`,
                }
              : {}),
          },
        },
        overrideAccess: true,
        context: { skipMail: true },
      }).catch(() => undefined)
    }

    const regPaise = toPaise(regDeducted)
    await postLedgerEntry(payload, {
      idempotencyKey: `SYNC:REG_DEDUCT:${created.id}`,
      transactionDate: paidIso,
      transactionType: 'teacher_registration_fee',
      financialCategory: 'revenue',
      sourceModule: 'registration',
      collectionMode: 'platform',
      debitAccountCode: 'PAYABLE_TEACHER',
      creditAccountCode: 'REV_REGISTRATION',
      grossAmountPaise: regPaise,
      directCostPaise: 0,
      netAmountPaise: regPaise,
      paymentMethod: 'payout_deduction',
      paymentStatus: 'settled',
      referenceId: `REG-DEDUCT-PO-${created.id}`,
      description: `Annual registration fee (₹${regDeducted}) deducted from teacher payout #${created.id}`,
      teacherId: teacherProfileId,
      allocationId,
      teacherPayoutId: created.id,
      createdById: admin?.id ?? null,
    }).catch(() => undefined)
  }
  // Post immutable ledger entry and update MonthlyCommissionRecords if present
  const amtPaise = toPaise(amount)
  await postLedgerEntry(payload, {
    idempotencyKey: `SYNC:PAYOUT:${created.id}`,
    transactionDate: paidAt.toISOString(),
    transactionType: 'teacher_payout',
    financialCategory: 'direct_cost',
    sourceModule: 'payouts',
    collectionMode: 'platform',
    debitAccountCode: 'PAYABLE_TEACHER',
    creditAccountCode: 'BANK_MAIN',
    grossAmountPaise: amtPaise,
    directCostPaise: amtPaise,
    netAmountPaise: -amtPaise,
    paymentMethod: (body.paymentMethod as string) || 'upi',
    paymentStatus: 'settled',
    referenceId: text('utr', 120) || text('razorpayPayoutId', 120) || text('reference', 120) || `PO-${created.id}`,
    description: `Teacher payout for ${month} (Allocation #${allocationId})`,
    teacherId: extractRelationId(a.teacher) as number | null,
    allocationId,
    teacherPayoutId: created.id,
    createdById: admin?.id ?? null,
  }).catch(() => undefined)

  const mcr = await (payload as any).find({
    collection: 'monthly-commission-records',
    where: { idempotencyKey: { equals: `MCR:${allocationId}:${month}` } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  }).catch(() => ({ docs: [] }))
  if (mcr.docs[0]) {
    const rec = mcr.docs[0]
    await (payload as any).update({
      collection: 'monthly-commission-records',
      id: rec.id,
      data: {
        paidAmountPaise: amtPaise,
        payoutStatus: amtPaise >= Number(rec.teacherPayablePaise || 0) ? 'paid' : 'processing',
        payoutReference: text('utr', 120) || text('reference', 120) || undefined,
      },
      overrideAccess: true,
    }).catch(() => undefined)
  }

  const { pushPayoutPaid } = await import('@/services/pushEvents')
  pushPayoutPaid(payload, allocationId, amount, month)
  return { id: created.id, amount, month, paymentMethod: body.paymentMethod || 'upi' }
}

// Razorpay payout statuses after which no money reached the teacher. `processed` is the only success;
// everything else (pending, queued, scheduled, processing, unknown) may still move money.
const NOT_PAID = ['failed', 'reversed', 'rejected', 'cancelled']

type RazorpayXReply = { ok: boolean; status: number; data: any }

/** One RazorpayX call. `status` 0 means no answer was received. */
async function razorpayX(path: string, init: RequestInit, keyId: string, keySecret: string): Promise<RazorpayXReply> {
  try {
    const res = await fetch(`https://api.razorpay.com/v1${path}`, {
      ...init,
      headers: { Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`, ...init.headers },
      signal: AbortSignal.timeout(20_000),
    })
    const data = await res.json().catch(() => null)
    return { ok: res.ok && data !== null, status: res.status, data }
  } catch {
    return { ok: false, status: 0, data: null }
  }
}

/** A definite refusal: Razorpay answered and created nothing. Timeouts, conflicts, rate limits and 5xx are not. */
const refused = (r: RazorpayXReply) => r.status >= 400 && r.status < 500 && r.status !== 409 && r.status !== 429

/** Queries RazorpayX for existing payouts matching `referenceId`. */
async function lookupRazorpayPayouts(referenceId: string, accountNumber: string, keyId: string, keySecret: string) {
  const query = new URLSearchParams({ account_number: accountNumber, reference_id: referenceId, count: '100' })
  const lookup = await razorpayX(`/payouts?${query}`, { method: 'GET' }, keyId, keySecret)
  const earlier = lookup.ok && Array.isArray(lookup.data?.items)
    ? (lookup.data.items as any[]).filter((p) => p.reference_id === referenceId)
    : []
  return { lookup, earlier }
}

/**
 * Pays a teacher's student-month through RazorpayX (UPI). The month is recorded as paid only when Razorpay
 * reports the payout `processed`. Calling again for the same month checks the existing payout instead of
 * sending money twice. New money goes only to a UPI ID saved on the teacher, for the amount due
 * (otherwise `409`, nothing sent). The result is one of:
 *   success          recorded as paid
 *   pending          money may be on its way; do not pay manually, call again later
 *   fallbackToManual Razorpay refused or the payout failed; paying manually is safe
 */
export async function initiateRazorpayPayout(payload: Payload, admin: AuthUserRecord, body: Record<string, any>) {
  const allocationId = Number(body.allocationId)
  const month = String(body.month || '')
  const upiId = String(body.upiId || '').trim()
  const amount = Number(body.amount)

  if (!allocationId || !month) throw bad('allocationId', 'allocationId and month are required.')
  if (!upiId) throw bad('upiId', 'Teacher UPI ID is required for Razorpay UPI payout.')
  if (!Number.isFinite(amount) || amount <= 0) throw bad('amount', 'Valid amount is required.')
  // Validate before any money moves: unknown allocation, wrong month or an already paid month stop here.
  const { allocation } = await findPayableAllocation(payload, allocationId, month)

  const cfg = getRazorpayConfig()
  if (!cfg.configured) throw new ServiceError('Razorpay is not configured. Record the payment manually.', 503)
  const accountNumber = process.env.RAZORPAY_ACCOUNT_NUMBER?.trim()
  if (!accountNumber) {
    throw new ServiceError('Automatic payout is not set up (RAZORPAY_ACCOUNT_NUMBER is missing). Record the payment manually.', 503)
  }

  const teacherName = String(body.teacherName || '').trim().slice(0, 50)
  const contactName = teacherName.length >= 3 ? teacherName : 'Teacher'
  const referenceId = `PO_${allocationId}_${month.replace('-', '')}`

  const pending = (message: string, payout?: any) => ({
    success: false,
    pending: true,
    fallbackToManual: false,
    message,
    payoutStatus: (payout?.status as string | undefined) ?? 'unknown',
    razorpayPayoutId: (payout?.id as string | undefined) ?? null,
  })
  const target = () => savedPayoutTarget(payload, allocation, upiId, amount)
  const manual = (message: string, to: { upiId: string; amount: number }) => ({
    success: false,
    pending: false,
    fallbackToManual: true,
    message,
    upiUri: `upi://pay?pa=${encodeURIComponent(to.upiId)}&pn=${encodeURIComponent(contactName)}&am=${to.amount}&cu=INR&tn=${encodeURIComponent(`Wellfind-Payout-${month}`)}`,
  })
  const waiting = (payout: any) =>
    pending(`Razorpay payout is "${payout?.status ?? 'unknown'}". It is not marked paid yet. Check again later and do not pay manually.`, payout)

  /** Records a payout that Razorpay reports as processed, using Razorpay's amount. */
  const confirm = async (payout: any, sentTo?: string) => {
    try {
      const record = await recordPayout(
        payload,
        admin,
        {
          allocationId,
          month,
          amount: typeof payout.amount === 'number' ? payout.amount / 100 : amount,
          paidAt: new Date().toISOString(),
          reference: payout.utr || payout.id,
          paymentMethod: 'razorpay',
          razorpayPayoutId: payout.id,
          utr: payout.utr || payout.id,
          note: 'Razorpay UPI payout (processed)',
          payoutDetails: { upiId: sentTo, razorpayPayoutId: payout.id, status: payout.status },
        },
        { skipRazorpayCheck: true },
      )
      return { success: true, pending: false, fallbackToManual: false, payout, record, message: 'Razorpay payout processed and recorded.' }
    } catch (err) {
      payload.logger.error({ err, msg: `Razorpay payout ${payout.id} is processed but was not recorded` })
      return pending('Razorpay has paid this, but saving it failed. Check again to record it and do not pay manually.', payout)
    }
  }

  // 1. What does Razorpay already hold for this student-month?
  const { lookup, earlier } = await lookupRazorpayPayouts(referenceId, accountNumber, cfg.keyId!, cfg.keySecret!)
  if (refused(lookup)) return manual(lookup.data?.error?.description || `Razorpay Payouts returned status ${lookup.status}.`, await target())
  if (!lookup.ok || !Array.isArray(lookup.data?.items)) {
    return pending('Could not check this payout with Razorpay, so nothing was sent. Try again before paying manually.')
  }
  const live = earlier.find((p) => !NOT_PAID.includes(p.status))
  if (live) return live.status === 'processed' ? confirm(live) : waiting(live)

  // 2. Send a new payout. Checked only here, so a payout already sent can still be looked up and recorded
  // after the teacher's details or the due amount change.
  const to = await target()
  // The same request within the hour reuses the key, so Razorpay cannot pay it twice.
  const attempt = [referenceId, earlier.length, to.upiId, new Date().toISOString().slice(0, 13)].join('|')
  const created = await razorpayX(
    '/payouts',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Payout-Idempotency': createHash('sha256').update(attempt).digest('hex').slice(0, 32),
      },
      body: JSON.stringify({
        account_number: accountNumber,
        fund_account: { account_type: 'vpa', vpa: { address: to.upiId }, contact: { name: contactName, type: 'vendor' } },
        amount: Math.round(to.amount * 100), // paise
        currency: 'INR',
        mode: 'UPI',
        purpose: 'payout',
        queue_if_low_balance: true,
        reference_id: referenceId,
        narration: `Wellfind ${month.replace('-', '')} Payout`, // Razorpay allows letters, digits and spaces only
      }),
    },
    cfg.keyId!,
    cfg.keySecret!,
  )

  if (refused(created)) return manual(created.data?.error?.description || `Razorpay Payouts returned status ${created.status}.`, to)
  if (!created.ok || !created.data?.id) {
    return pending('Razorpay did not confirm the request, so the payout may or may not exist. Check again before paying manually.')
  }
  if (created.data.status === 'processed') return confirm(created.data, to.upiId)
  if (NOT_PAID.includes(created.data.status)) {
    return manual(created.data.status_details?.description || `Razorpay payout ${created.data.status}.`, to)
  }
  return waiting(created.data)
}

export async function undoPayout(payload: Payload, id: number) {
  const doc = await (payload as any).findByID({ collection: 'teacher-payouts', id, depth: 0, disableErrors: true, overrideAccess: true })
  if (!doc) throw new ServiceError('Payout not found.', 404)
  // Post an immutable reversal entry in the ledger before removing the active payout lock row
  const ledgerRes = await (payload as any).find({
    collection: 'financial-transactions',
    where: { teacherPayout: { equals: id } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  }).catch(() => ({ docs: [] }))
  if (ledgerRes.docs[0]) {
    await postReversalEntry(payload, ledgerRes.docs[0].id, null, `Payout #${id} undone`).catch(() => undefined)
  }
  await (payload as any).delete({ collection: 'teacher-payouts', id, overrideAccess: true })
  return { id }
}

/** Handles RazorpayX `payout.*` webhook events (signature already verified by `handleRazorpayWebhook`). */
export async function handleRazorpayPayoutWebhook(
  payload: Payload,
  body: any,
  eventId: string | null,
): Promise<{ ok: boolean; status: number; message: string }> {
  const type = String(body?.event || '')
  const entity = body?.payload?.payout?.entity
  if (!entity || typeof entity !== 'object') {
    return { ok: true, status: 200, message: 'Ignored (no payout entity).' }
  }

  const ref = String(entity.reference_id || '')
  const match = /^PO_(\d+)_(\d{4})(\d{2})$/.exec(ref)
  const parsed = match ? { allocationId: Number(match[1]), month: `${match[2]}-${match[3]}` } : null

  try {
    if (type === 'payout.processed') {
      if (!parsed) return { ok: true, status: 200, message: 'Ignored (no payout reference).' }
      const existing = await (payload as any).find({
        collection: 'teacher-payouts',
        where: { and: [{ allocation: { equals: parsed.allocationId } }, { month: { equals: parsed.month } }] },
        limit: 1,
        depth: 0,
        overrideAccess: true,
      })
      if (existing.docs.length > 0) return { ok: true, status: 200, message: 'Payout already recorded.' }

      const alloc = (await (payload as any).findByID({
        collection: 'teacher-allocations',
        id: parsed.allocationId,
        depth: 0,
        disableErrors: true,
        overrideAccess: true,
      })) as Record<string, any> | null
      if (!alloc || !monthsFor(alloc).includes(parsed.month)) {
        return { ok: true, status: 200, message: 'Ignored (unknown payout allocation).' }
      }

      const amount = typeof entity.amount === 'number' ? entity.amount / 100 : alloc.teacherPayout
      await recordPayout(
        payload,
        null,
        {
          allocationId: parsed.allocationId,
          month: parsed.month,
          amount,
          paidAt: new Date().toISOString(),
          reference: entity.utr || entity.id,
          paymentMethod: 'razorpay',
          razorpayPayoutId: entity.id,
          utr: entity.utr || entity.id,
          note: 'Razorpay UPI payout (processed via webhook)',
          payoutDetails: { razorpayPayoutId: entity.id, status: entity.status, eventId },
        },
        { skipRazorpayCheck: true },
      )
      return { ok: true, status: 200, message: 'Payout recorded.' }
    }

    if (type === 'payout.reversed' || entity.status === 'reversed') {
      const where = entity.id
        ? { razorpayPayoutId: { equals: String(entity.id) } }
        : parsed
          ? { and: [{ allocation: { equals: parsed.allocationId } }, { month: { equals: parsed.month } }, { paymentMethod: { equals: 'razorpay' } }] }
          : null
      if (!where) return { ok: true, status: 200, message: 'Ignored (no payout identifier).' }
      const found = await (payload as any).find({ collection: 'teacher-payouts', where, limit: 10, depth: 0, overrideAccess: true })
      if (found.docs.length === 0) return { ok: true, status: 200, message: 'Ignored (payout not recorded).' }
      for (const doc of found.docs as Record<string, any>[]) {
        await (payload as any).delete({ collection: 'teacher-payouts', id: doc.id, overrideAccess: true })
      }
      return { ok: true, status: 200, message: 'Reversed payout removed.' }
    }

    if (NOT_PAID.includes(entity.status) || type === 'payout.failed' || type === 'payout.rejected' || type === 'payout.cancelled') {
      return { ok: true, status: 200, message: 'Payout failure noted.' }
    }
  } catch (err) {
    payload.logger.error({ err, msg: `Razorpay payout webhook failed for ${ref || entity.id}` })
    return { ok: false, status: 500, message: 'Processing failed.' }
  }

  return { ok: true, status: 200, message: 'Payout event ignored.' }
}
