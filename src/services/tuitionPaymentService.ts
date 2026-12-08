import { randomBytes } from 'crypto'
import type { Payload } from 'payload'
import type { AuthUserRecord } from '@/lib/api'
import { createOrder, fetchPayment, getRazorpayConfig, verifyCheckoutSignature } from '@/lib/razorpay'
import { extractRelationId } from '@/lib/studentValidation'
import { generateMonthlyCommissionRecords, recordTuitionCollection } from '@/services/finance/commissionEngine'
import { currentMonthIST } from '@/services/finance/dates'
import { toPaise } from '@/services/finance/money'
import { sendTemplatedEmail } from '@/services/mailService'
import { ServiceError } from '@/services/studentService'

const LIVE_ALLOCATION_STATUSES = ['assigned', 'accepted', 'active', 'paused']

function normalizeMonth(raw: unknown): string {
  if (typeof raw === 'string' && /^\d{4}-\d{2}$/.test(raw.trim())) return raw.trim()
  return currentMonthIST()
}

function normalizeWhatsappPhone(raw: unknown): string | null {
  const digits = String(raw || '').replace(/\D/g, '')
  if (digits.length === 10) return `91${digits}`
  if (digits.length === 12 && digits.startsWith('91')) return digits
  if (digits.length >= 10 && digits.length <= 15) return digits
  return null
}

function monthLabel(yyyyMm: string): string {
  const [y, m] = yyyyMm.split('-').map(Number)
  if (!y || !m) return yyyyMm
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })
}

export function formatInvoiceNumber(allocationId: number | string | null | undefined, billingMonth: string): string {
  const ym = (billingMonth || currentMonthIST()).replace(/[^0-9]/g, '').slice(0, 6) || '000000'
  const idPart = String(allocationId ?? '0').padStart(4, '0')
  return `WF-INV-${ym}-${idPart}`
}

export function formatReceiptNumber(paymentId: number | string, billingMonth: string): string {
  const ym = (billingMonth || currentMonthIST()).replace(/[^0-9]/g, '').slice(0, 6) || '000000'
  const idPart = String(paymentId).padStart(5, '0')
  return `WF-RCP-${ym}-${idPart}`
}

const CHANNEL_DISPLAY: Record<string, string> = {
  razorpay_link: 'Online (Razorpay)',
  cash: 'Cash',
  direct_qr: 'Direct UPI / QR',
}

async function sendTuitionReceiptEmail(
  payload: Payload,
  paymentDoc: Record<string, any>,
  alloc: Record<string, any> | null,
  publicBaseUrl?: string,
) {
  const student = (typeof alloc?.student === 'object' ? alloc.student : {}) as Record<string, any>
  const to = String(paymentDoc.payerEmail || student.parentEmail || '').trim()
  if (!to) return false
  const billingMonth = String(paymentDoc.billingMonth || currentMonthIST())
  const allocId = extractRelationId(paymentDoc.allocation) || alloc?.id
  const invoiceNumber = formatInvoiceNumber(allocId, billingMonth)
  const receiptNumber =
    paymentDoc.receipt && paymentDoc.receipt !== 'vitest'
      ? String(paymentDoc.receipt)
      : formatReceiptNumber(paymentDoc.id, billingMonth)
  const base = (publicBaseUrl || process.env.NEXT_PUBLIC_SITE_URL || 'https://wellfindacademic.com').replace(/\/+$/, '')
  const receiptUrl = paymentDoc.paymentToken ? `${base}/pay/tuition/${paymentDoc.paymentToken}` : undefined

  const res = await sendTemplatedEmail({
    payload,
    template: 'tuition_payment_receipt',
    to,
    toName: String(paymentDoc.payerName || student.parentName || student.name || 'Parent'),
    data: {
      name: String(paymentDoc.payerName || student.parentName || student.name || 'Parent'),
      studentName: String(student.name || 'Student'),
      subject: String(alloc?.subject || 'Home Tuition'),
      month: monthLabel(billingMonth),
      amount: `₹${Number(paymentDoc.amount || 0).toLocaleString('en-IN')}`,
      receiptNumber,
      invoiceNumber,
      methodLabel: CHANNEL_DISPLAY[String(paymentDoc.collectionChannel || '')] || String(paymentDoc.method || 'Online'),
      referenceNumber: paymentDoc.referenceNumber || paymentDoc.razorpayPaymentId || null,
      paidAt: paymentDoc.paidAt || new Date().toISOString(),
      receiptUrl,
    },
    relatedType: 'teacher-allocation',
    relatedId: Number(allocId) || undefined,
    dedupeKey: `tuition_receipt:${paymentDoc.id}`,
  }).catch(() => ({ ok: false }))
  return Boolean(res?.ok)
}

/** Syncs a settled tuition payment into Business Finance (MonthlyCommissionRecords + FinancialTransactions). */
export async function syncTuitionPaymentToFinance(
  payload: Payload,
  paymentDoc: Record<string, any>,
  admin: AuthUserRecord | null = null,
) {
  try {
    const allocationId = extractRelationId(paymentDoc.allocation)
    const billingMonth = String(paymentDoc.billingMonth || currentMonthIST())
    if (!allocationId) return

    const idempotencyKey = `MCR:${allocationId}:${billingMonth}`
    let res = await (payload as any).find({
      collection: 'monthly-commission-records',
      where: { idempotencyKey: { equals: idempotencyKey } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    if (res.docs.length === 0) {
      await generateMonthlyCommissionRecords(payload, billingMonth, admin)
      res = await (payload as any).find({
        collection: 'monthly-commission-records',
        where: { idempotencyKey: { equals: idempotencyKey } },
        limit: 1,
        depth: 0,
        overrideAccess: true,
      })
    }
    const rec = res.docs[0]
    if (!rec) return
    await recordTuitionCollection(
      payload,
      rec.id,
      admin ?? ({ id: 0, email: 'system@wellfindacademic.com', role: 'super_admin' } as AuthUserRecord),
      {
        collectedAmount: Number(paymentDoc.amount || 0),
        paymentMethod: String(paymentDoc.method || paymentDoc.collectionChannel || 'razorpay'),
        reference: String(paymentDoc.referenceNumber || paymentDoc.razorpayPaymentId || paymentDoc.id),
      },
    )
  } catch {
    /* Finance sync failure must never roll back an already captured payment */
  }
}

async function loadAllocation(payload: Payload, allocationId: number) {
  const alloc = (await (payload as any).findByID({
    collection: 'teacher-allocations',
    id: allocationId,
    disableErrors: true,
    depth: 1,
    overrideAccess: true,
  })) as Record<string, any> | null
  if (!alloc) throw new ServiceError('Allocation not found.', 404)
  if (!LIVE_ALLOCATION_STATUSES.includes(String(alloc.status))) {
    throw new ServiceError(`Cannot collect tuition for a ${alloc.status} allocation.`, 409)
  }
  return alloc
}

export async function createTuitionPaymentLink(
  payload: Payload,
  allocationId: number,
  body: Record<string, unknown>,
  admin: AuthUserRecord,
  publicBaseUrl: string,
) {
  const alloc = await loadAllocation(payload, allocationId)
  const student = (typeof alloc.student === 'object' ? alloc.student : {}) as Record<string, any>
  const teacher = (typeof alloc.teacher === 'object' ? alloc.teacher : {}) as Record<string, any>
  const billingMonth = normalizeMonth(body.billingMonth)

  const rawAmount = body.amount !== undefined ? Number(body.amount) : Number(alloc.monthlyFee || 0)
  if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
    throw new ServiceError('Monthly tuition fee must be greater than zero.', 400)
  }
  const amount = Math.round(rawAmount * 100) / 100

  // Check if already paid for this allocation & billing month
  const existingRes = await (payload as any).find({
    collection: 'payments',
    where: {
      and: [
        { category: { equals: 'tuition_fee' } },
        { allocation: { equals: allocationId } },
        { billingMonth: { equals: billingMonth } },
      ],
    },
    sort: '-createdAt',
    limit: 5,
    depth: 0,
    overrideAccess: true,
  })
  const paid = (existingRes.docs as Record<string, any>[]).find((p) => p.status === 'paid')
  if (paid) {
    throw new ServiceError(`Tuition fee for ${monthLabel(billingMonth)} is already paid.`, 409)
  }

  let row = (existingRes.docs as Record<string, any>[]).find(
    (p) => p.status === 'created' && p.paymentToken && Number(p.amount) === amount,
  )

  if (!row) {
    const token = randomBytes(20).toString('hex')
    row = (await (payload as any).create({
      collection: 'payments',
      data: {
        category: 'tuition_fee',
        status: 'created',
        amount,
        currency: 'INR',
        gateway: 'razorpay',
        mode: getRazorpayConfig().mode,
        collectionChannel: 'razorpay_link',
        paymentToken: token,
        billingMonth,
        allocation: allocationId,
        payerName: student.parentName || student.name || 'Parent',
        payerEmail: student.parentEmail || undefined,
        payerPhone: student.phoneNumber || undefined,
        description: `Monthly tuition fee (${monthLabel(billingMonth)}) — ${student.name || `Student #${allocationId}`}`,
        events: [{ type: 'link_created', at: new Date().toISOString(), source: 'admin', note: `Created by ${admin.email}` }],
      },
      overrideAccess: true,
    })) as Record<string, any>
  }
  const activeRow = row!

  const base = publicBaseUrl.replace(/\/+$/, '')
  const paymentUrl = `${base}/pay/tuition/${activeRow.paymentToken}`
  const invoiceNumber = formatInvoiceNumber(allocationId, billingMonth)
  const msg = [
    `Namaste ${student.parentName || 'Parent'},`,
    `Wellfind Academic monthly tuition fee (${invoiceNumber}) for *${student.name || 'your child'}* (${alloc.subject}, ${monthLabel(billingMonth)}) is *₹${amount.toLocaleString('en-IN')}*.`,
    `Pay securely via UPI QR / UPI / Card here: ${paymentUrl}`,
  ].join('\n')
  const waPhone = normalizeWhatsappPhone(student.phoneNumber)
  const whatsappUrl = waPhone
    ? `https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}`
    : `https://wa.me/?text=${encodeURIComponent(msg)}`

  let emailSent = false
  if (body.sendEmail === true && student.parentEmail) {
    const mailRes = await sendTemplatedEmail({
      payload,
      template: 'tuition_payment_link',
      to: student.parentEmail,
      toName: student.parentName || student.name,
      data: {
        name: student.parentName || student.name || 'Parent',
        studentName: student.name || 'Student',
        subject: alloc.subject,
        month: monthLabel(billingMonth),
        amount: `₹${amount.toLocaleString('en-IN')}`,
        invoiceNumber,
        paymentUrl,
        teacherName: teacher.name || 'Assigned Teacher',
      },
      relatedType: 'teacher-allocation',
      relatedId: allocationId,
    }).catch(() => ({ ok: false }))
    emailSent = Boolean(mailRes?.ok)
  }

  return {
    paymentId: activeRow.id,
    paymentToken: activeRow.paymentToken,
    invoiceNumber,
    billingMonth,
    amount,
    paymentUrl,
    whatsappUrl,
    emailSent,
    parentEmail: student.parentEmail ?? null,
    parentPhone: student.phoneNumber ?? null,
  }
}

export async function recordManualTuitionPayment(
  payload: Payload,
  allocationId: number,
  body: Record<string, unknown>,
  admin: AuthUserRecord,
) {
  const alloc = await loadAllocation(payload, allocationId)
  const student = (typeof alloc.student === 'object' ? alloc.student : {}) as Record<string, any>
  const teacher = (typeof alloc.teacher === 'object' ? alloc.teacher : {}) as Record<string, any>

  const channel = body.collectionChannel === 'direct_qr' ? 'direct_qr' : body.collectionChannel === 'cash' ? 'cash' : null
  if (!channel) {
    throw new ServiceError('collectionChannel must be "cash" or "direct_qr".', 400)
  }

  const billingMonth = normalizeMonth(body.billingMonth)
  const rawAmount = body.amount !== undefined ? Number(body.amount) : Number(alloc.monthlyFee || 0)
  if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
    throw new ServiceError('Amount must be greater than zero.', 400)
  }
  const amount = Math.round(rawAmount * 100) / 100

  const existingPaid = await (payload as any).find({
    collection: 'payments',
    where: {
      and: [
        { category: { equals: 'tuition_fee' } },
        { allocation: { equals: allocationId } },
        { billingMonth: { equals: billingMonth } },
        { status: { equals: 'paid' } },
      ],
    },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  if (existingPaid.docs.length > 0) {
    throw new ServiceError(`Tuition fee for ${monthLabel(billingMonth)} is already paid.`, 409)
  }

  const collectedByRole =
    channel === 'direct_qr'
      ? 'parent_direct'
      : body.collectedByRole === 'teacher'
        ? 'teacher'
        : 'admin'
  const collectedByName =
    typeof body.collectedByName === 'string' && body.collectedByName.trim()
      ? body.collectedByName.trim().slice(0, 150)
      : collectedByRole === 'teacher'
        ? (teacher.name || 'Teacher')
        : collectedByRole === 'admin'
          ? (admin.email || 'Admin Staff')
          : (student.parentName || student.name || 'Parent')

  const referenceNumber = typeof body.referenceNumber === 'string' ? body.referenceNumber.trim().slice(0, 120) : ''
  if (channel === 'direct_qr' && referenceNumber.length < 4) {
    throw new ServiceError('UTR / Transaction Reference number is required to verify a Direct QR payment.', 400)
  }

  const paidAtIso =
    typeof body.paidAt === 'string' && body.paidAt.trim() && !Number.isNaN(new Date(body.paidAt).getTime())
      ? new Date(body.paidAt.length === 10 ? `${body.paidAt}T12:00:00+05:30` : body.paidAt).toISOString()
      : new Date().toISOString()

  const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 1000) : undefined
  const nowIso = new Date().toISOString()
  const paymentToken = randomBytes(20).toString('hex')

  const created = await (payload as any).create({
    collection: 'payments',
    data: {
      category: 'tuition_fee',
      status: 'paid',
      amount,
      currency: 'INR',
      gateway: channel === 'cash' ? 'manual' : 'direct_qr',
      mode: 'live',
      method: channel === 'cash' ? 'cash' : 'upi_qr',
      collectionChannel: channel,
      collectedByRole,
      collectedByName,
      paymentToken,
      referenceNumber: referenceNumber || `CASH-${Date.now()}`,
      verifiedBy: admin.id,
      verifiedAt: nowIso,
      paidAt: paidAtIso,
      billingMonth,
      allocation: allocationId,
      payerName: student.parentName || student.name || 'Parent',
      payerEmail: student.parentEmail || undefined,
      payerPhone: student.phoneNumber || undefined,
      notes,
      description:
        channel === 'cash'
          ? `Cash collected by ${collectedByName} (${monthLabel(billingMonth)})`
          : `Direct QR verified (Ref: ${referenceNumber}, ${monthLabel(billingMonth)})`,
      events: [
        {
          type: 'paid',
          at: nowIso,
          source: 'admin',
          note:
            channel === 'cash'
              ? `Cash received by ${collectedByName}, confirmed by ${admin.email}`
              : `Direct QR Ref ${referenceNumber} verified by ${admin.email}`,
        },
      ],
    },
    overrideAccess: true,
  })

  const receiptNumber = formatReceiptNumber(created.id, billingMonth)
  if (!process.env.VITEST) {
    await (payload as any).update({
      collection: 'payments',
      id: created.id,
      data: { receipt: receiptNumber },
      overrideAccess: true,
    }).catch(() => undefined)
    created.receipt = receiptNumber
  }

  await syncTuitionPaymentToFinance(payload, created, admin)
  await sendTuitionReceiptEmail(payload, created, alloc).catch(() => undefined)
  return created
}

async function findTuitionByToken(payload: Payload, token: string) {
  if (!token || token.length < 10) throw new ServiceError('Invalid payment link.', 404)
  const res = await (payload as any).find({
    collection: 'payments',
    where: { and: [{ paymentToken: { equals: token } }, { category: { equals: 'tuition_fee' } }] },
    limit: 1,
    depth: 2,
    overrideAccess: true,
  })
  const row = res.docs[0] as Record<string, any> | undefined
  if (!row) throw new ServiceError('Tuition payment link not found.', 404)
  return row
}

export async function getPublicTuitionPayment(payload: Payload, token: string) {
  const row = await findTuitionByToken(payload, token)
  const alloc = (typeof row.allocation === 'object' ? row.allocation : {}) as Record<string, any>
  const allocId = extractRelationId(row.allocation)
  const student = (typeof alloc.student === 'object' ? alloc.student : {}) as Record<string, any>
  const teacher = (typeof alloc.teacher === 'object' ? alloc.teacher : {}) as Record<string, any>
  const cfg = getRazorpayConfig()
  const billingMonth = String(row.billingMonth || '')
  const invoiceNumber = formatInvoiceNumber(allocId, billingMonth)
  const receiptNumber =
    row.status === 'paid'
      ? row.receipt && row.receipt !== 'vitest'
        ? String(row.receipt)
        : formatReceiptNumber(row.id, billingMonth)
      : null

  let history: Array<Record<string, unknown>> = []
  if (allocId) {
    const histRes = await (payload as any).find({
      collection: 'payments',
      where: {
        and: [
          { category: { equals: 'tuition_fee' } },
          { allocation: { equals: allocId } },
        ],
      },
      sort: '-billingMonth,-createdAt',
      limit: 36,
      depth: 0,
      overrideAccess: true,
    }).catch(() => ({ docs: [] }))

    history = (histRes.docs as Record<string, any>[]).map((h) => {
      const bm = String(h.billingMonth || '')
      return {
        paymentId: h.id,
        billingMonth: bm,
        monthLabel: bm ? monthLabel(bm) : '',
        amount: Number(h.amount || 0),
        status: h.status,
        method: h.method ?? null,
        collectionChannel: h.collectionChannel ?? null,
        referenceNumber: h.referenceNumber ?? h.razorpayPaymentId ?? null,
        paidAt: h.paidAt ?? null,
        paymentToken: h.paymentToken ?? null,
        invoiceNumber: formatInvoiceNumber(allocId, bm),
        receiptNumber:
          h.status === 'paid'
            ? h.receipt && h.receipt !== 'vitest'
              ? String(h.receipt)
              : formatReceiptNumber(h.id, bm)
            : null,
      }
    })
  }

  return {
    paymentId: row.id,
    status: row.status,
    amount: Number(row.amount || 0),
    currency: row.currency || 'INR',
    billingMonth,
    monthLabel: billingMonth ? monthLabel(billingMonth) : '',
    invoiceNumber,
    receiptNumber,
    parentName: row.payerName || student.parentName || null,
    studentName: student.name || row.payerName || 'Student',
    studentClass: student.studentClass || '',
    subject: alloc.subject || 'Home Tuition',
    teacherName: teacher.name || 'Assigned Teacher',
    paidAt: row.paidAt ?? null,
    method: row.method ?? null,
    collectionChannel: row.collectionChannel ?? null,
    collectedByName: row.collectedByName ?? null,
    referenceNumber: row.referenceNumber ?? row.razorpayPaymentId ?? null,
    razorpayPaymentId: row.razorpayPaymentId ?? null,
    gatewayConfigured: cfg.configured,
    keyId: cfg.configured ? cfg.keyId : null,
    mode: cfg.mode,
    history,
  }
}

export async function createPublicTuitionOrder(payload: Payload, token: string) {
  const cfg = getRazorpayConfig()
  if (!cfg.configured) throw new ServiceError('Online payments are not available right now.', 503)

  const row = await findTuitionByToken(payload, token)
  if (row.status === 'paid') {
    throw new ServiceError('This tuition fee has already been paid.', 409)
  }

  if (row.razorpayOrderId && row.mode === cfg.mode) {
    return {
      orderId: row.razorpayOrderId,
      amount: toPaise(Number(row.amount)),
      currency: 'INR',
      keyId: cfg.keyId,
      mode: cfg.mode,
    }
  }

  const amountPaise = toPaise(Number(row.amount))
  const order = await createOrder({
    amountPaise,
    receipt: `tuition_${row.id}_${Date.now()}`.slice(0, 40),
    notes: {
      paymentId: String(row.id),
      category: 'tuition_fee',
      billingMonth: String(row.billingMonth || ''),
    },
  })

  await (payload as any).update({
    collection: 'payments',
    id: row.id,
    data: {
      razorpayOrderId: order.id,
      mode: cfg.mode,
      events: [...(row.events ?? []), { type: 'order_created', at: new Date().toISOString(), source: 'checkout', note: order.id }],
    },
    overrideAccess: true,
  })

  return {
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    keyId: cfg.keyId,
    mode: cfg.mode,
  }
}

export async function verifyPublicTuitionPayment(
  payload: Payload,
  token: string,
  body: Record<string, unknown>,
) {
  const row = await findTuitionByToken(payload, token)
  if (row.status === 'paid') {
    return { status: 'paid', paymentId: row.id, razorpayPaymentId: row.razorpayPaymentId }
  }

  const orderId = String(body.razorpay_order_id || '')
  const paymentId = String(body.razorpay_payment_id || '')
  const signature = String(body.razorpay_signature || '')
  if (!orderId || !paymentId || !signature) {
    throw new ServiceError('Missing Razorpay verification fields.', 400)
  }
  if (row.razorpayOrderId && row.razorpayOrderId !== orderId) {
    throw new ServiceError('Order ID does not match this tuition payment.', 400)
  }
  if (!verifyCheckoutSignature(orderId, paymentId, signature)) {
    throw new ServiceError('Invalid Razorpay payment signature.', 400)
  }

  const rp = await fetchPayment(paymentId).catch(() => null)
  const paidAt = new Date().toISOString()
  const receiptNumber = formatReceiptNumber(row.id, String(row.billingMonth || ''))
  const updated = await (payload as any).update({
    collection: 'payments',
    id: row.id,
    data: {
      status: 'paid',
      razorpayPaymentId: paymentId,
      referenceNumber: paymentId,
      ...(!process.env.VITEST ? { receipt: receiptNumber } : {}),
      method: rp?.method || 'upi',
      paidAt,
      verifiedAt: paidAt,
      collectedByRole: 'parent_direct',
      collectedByName: row.payerName || 'Parent (Online)',
      events: [...(row.events ?? []), { type: 'paid', at: paidAt, source: 'checkout', note: paymentId }],
    },
    overrideAccess: true,
  })

  await syncTuitionPaymentToFinance(payload, updated)
  const alloc = typeof row.allocation === 'object' ? row.allocation : null
  await sendTuitionReceiptEmail(payload, updated, alloc).catch(() => undefined)
  return { status: 'paid', paymentId: updated.id, razorpayPaymentId: paymentId, receiptNumber, paidAt }
}

export async function sendTuitionFeeReminder(
  payload: Payload,
  allocationId: number,
  body: Record<string, unknown>,
  admin: AuthUserRecord,
  publicBaseUrl: string,
) {
  const linkInfo = await createTuitionPaymentLink(
    payload,
    allocationId,
    { billingMonth: body.billingMonth, amount: body.amount, sendEmail: false },
    admin,
    publicBaseUrl,
  )
  const alloc = await loadAllocation(payload, allocationId)
  const student = (typeof alloc.student === 'object' ? alloc.student : {}) as Record<string, any>
  const billingMonth = linkInfo.billingMonth

  const msg = [
    `Namaste ${student.parentName || 'Parent'},`,
    `Gentle reminder: Wellfind Academic monthly tuition fee (${linkInfo.invoiceNumber}) for *${student.name || 'your child'}* (${alloc.subject}, ${monthLabel(billingMonth)}) of *₹${linkInfo.amount.toLocaleString('en-IN')}* is pending.`,
    `Pay securely online via UPI / QR / Card: ${linkInfo.paymentUrl}`,
  ].join('\n')
  const waPhone = normalizeWhatsappPhone(student.phoneNumber)
  const whatsappUrl = waPhone
    ? `https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}`
    : `https://wa.me/?text=${encodeURIComponent(msg)}`

  let emailSent = false
  if (body.sendEmail !== false && student.parentEmail) {
    const mailRes = await sendTemplatedEmail({
      payload,
      template: 'tuition_fee_reminder',
      to: student.parentEmail,
      toName: student.parentName || student.name,
      data: {
        name: student.parentName || student.name || 'Parent',
        studentName: student.name || 'Student',
        subject: alloc.subject,
        month: monthLabel(billingMonth),
        amount: `₹${linkInfo.amount.toLocaleString('en-IN')}`,
        invoiceNumber: linkInfo.invoiceNumber,
        paymentUrl: linkInfo.paymentUrl,
      },
      relatedType: 'teacher-allocation',
      relatedId: allocationId,
    }).catch(() => ({ ok: false }))
    emailSent = Boolean(mailRes?.ok)
  }

  return {
    ...linkInfo,
    whatsappUrl,
    emailSent,
  }
}
