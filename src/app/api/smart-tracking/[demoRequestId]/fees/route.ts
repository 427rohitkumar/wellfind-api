import { getPayload } from 'payload'
import config from '@/payload.config'
import { notifyUsers } from '@/services/notificationService'
import {
  computeMonthlyFeeLedger,
  generateReceiptNumber,
  istMonthKey,
  verifyDemoRequestAccess,
} from '@/services/smartTrackingService'

export async function GET(
  request: Request,
  context: { params: Promise<{ demoRequestId: string }> },
): Promise<Response> {
  const { demoRequestId } = await context.params
  const payload = await getPayload({ config })
  const { user } = await payload.auth({ headers: request.headers })
  const access = await verifyDemoRequestAccess(payload, demoRequestId, user)
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status })

  const { demoRequest, teacherProfile } = access.data
  const url = new URL(request.url)
  const monthKey = url.searchParams.get('month')?.match(/^\d{4}-\d{2}$/)
    ? String(url.searchParams.get('month'))
    : istMonthKey()
  const drId = Number(demoRequest.id)

  const [sessionsRes, paymentsRes] = await Promise.all([
    (payload as any).find({
      collection: 'tuition-daily-sessions',
      where: { demoRequest: { equals: drId } },
      limit: 200,
      depth: 0,
      overrideAccess: true,
    }),
    (payload as any).find({
      collection: 'tuition-fee-payments',
      where: { demoRequest: { equals: drId } },
      sort: '-createdAt',
      limit: 60,
      depth: 0,
      overrideAccess: true,
    }),
  ])

  const ledger = computeMonthlyFeeLedger({
    monthKey,
    sessions: sessionsRes.docs ?? [],
    payments: paymentsRes.docs ?? [],
    agreedMonthlyFee: Number(demoRequest.agreedMonthlyFee) || 0,
    teachingSchedule: teacherProfile?.teachingSchedule || 'mon_fri',
  })

  return Response.json({ ledger, payments: paymentsRes.docs ?? [] })
}

export async function POST(
  request: Request,
  context: { params: Promise<{ demoRequestId: string }> },
): Promise<Response> {
  try {
    const { demoRequestId } = await context.params
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    const access = await verifyDemoRequestAccess(payload, demoRequestId, user)
    if (!access.ok) return Response.json({ error: access.error }, { status: access.status })

    const { demoRequest, role, teacherUserId, parentUserId, teacherProfile } = access.data
    const body = (await request.json().catch(() => ({}))) as {
      monthKey?: string
      amountPaid?: number
      paymentMethod?: 'cash' | 'upi' | 'bank' | 'online'
      referenceNote?: string
    }

    const monthKey = body.monthKey?.match(/^\d{4}-\d{2}$/) ? body.monthKey : istMonthKey()
    const amountPaid = Math.round(Number(body.amountPaid) || 0)
    if (amountPaid <= 0) return Response.json({ error: 'Amount paid must be greater than 0.' }, { status: 400 })

    const paymentMethod = ['cash', 'upi', 'bank', 'online'].includes(String(body.paymentMethod))
      ? body.paymentMethod!
      : 'upi'
    const drId = Number(demoRequest.id)

    const sessionsRes = await (payload as any).find({
      collection: 'tuition-daily-sessions',
      where: { demoRequest: { equals: drId } },
      limit: 200,
      depth: 0,
      overrideAccess: true,
    })
    const existingPaymentsRes = await (payload as any).find({
      collection: 'tuition-fee-payments',
      where: { demoRequest: { equals: drId } },
      limit: 60,
      depth: 0,
      overrideAccess: true,
    })

    const agreedMonthlyFee = Number(demoRequest.agreedMonthlyFee) || amountPaid
    const preLedger = computeMonthlyFeeLedger({
      monthKey,
      sessions: sessionsRes.docs ?? [],
      payments: existingPaymentsRes.docs ?? [],
      agreedMonthlyFee,
      teachingSchedule: teacherProfile?.teachingSchedule || 'mon_fri',
    })

    const nowIso = new Date().toISOString()
    const newTotal = preLedger.totalPaid + amountPaid
    const status = newTotal >= agreedMonthlyFee ? 'paid' : 'partial'
    const markedByRole: 'teacher' | 'parent' = role === 'parent' ? 'parent' : 'teacher'
    const receiptNumber = generateReceiptNumber(monthKey, drId)

    const payment = await (payload as any).create({
      collection: 'tuition-fee-payments',
      data: {
        demoRequest: drId,
        teacherUser: teacherUserId,
        parentUser: parentUserId,
        monthKey,
        confirmedClasses: preLedger.confirmedClasses,
        expectedClasses: preLedger.expectedClasses,
        agreedMonthlyFee,
        amountDue: Math.max(0, agreedMonthlyFee - newTotal),
        amountPaid,
        paymentMethod,
        status,
        receiptNumber,
        referenceNote: body.referenceNote ? String(body.referenceNote).slice(0, 300) : '',
        paidAt: nowIso,
        markedByRole,
        parentConfirmed: markedByRole === 'parent',
        ...(markedByRole === 'parent' ? { parentConfirmedAt: nowIso } : {}),
        teacherConfirmed: markedByRole === 'teacher',
        ...(markedByRole === 'teacher' ? { teacherConfirmedAt: nowIso } : {}),
      },
      overrideAccess: true,
    })

    const recipientId = markedByRole === 'teacher' ? parentUserId : teacherUserId
    const screen = markedByRole === 'teacher' ? `/parent/tracking/${drId}` : `/(app)/tracking/${drId}`
    await notifyUsers(payload, [recipientId], {
      type: 'tuition_fee_receipt',
      title: `Fee Receipt: ₹${amountPaid.toLocaleString('en-IN')} (${paymentMethod.toUpperCase()})`,
      body: `${markedByRole === 'teacher' ? 'Tutor' : 'Parent'} logged payment for ${monthKey}. Receipt #${receiptNumber}. Tap to confirm.`,
      entityType: 'demo-requests',
      entityId: drId,
      screen,
      dedupeKey: `receipt:${payment.id}`,
    })

    return Response.json({ message: `Receipt #${receiptNumber} created!`, payment }, { status: 201 })
  } catch (err) {
    console.error('[smart-tracking/fees] POST error:', err)
    return Response.json({ error: 'Could not record payment.' }, { status: 500 })
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ demoRequestId: string }> },
): Promise<Response> {
  try {
    const { demoRequestId } = await context.params
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    const access = await verifyDemoRequestAccess(payload, demoRequestId, user)
    if (!access.ok) return Response.json({ error: access.error }, { status: access.status })

    const body = (await request.json().catch(() => ({}))) as { paymentId?: number }
    if (!body.paymentId) return Response.json({ error: 'paymentId is required.' }, { status: 400 })

    const existing = await (payload as any)
      .findByID({ collection: 'tuition-fee-payments', id: Number(body.paymentId), depth: 0, overrideAccess: true })
      .catch(() => null)
    if (!existing || Number(existing.demoRequest) !== Number(access.data.demoRequest.id)) {
      return Response.json({ error: 'Receipt not found.' }, { status: 404 })
    }

    const nowIso = new Date().toISOString()
    const patch = access.data.role === 'parent'
      ? { parentConfirmed: true, parentConfirmedAt: nowIso }
      : { teacherConfirmed: true, teacherConfirmedAt: nowIso }

    const updated = await (payload as any).update({
      collection: 'tuition-fee-payments',
      id: Number(body.paymentId),
      data: patch,
      overrideAccess: true,
    })

    return Response.json({ message: 'Receipt confirmed!', payment: updated })
  } catch (err) {
    console.error('[smart-tracking/fees] PATCH error:', err)
    return Response.json({ error: 'Could not confirm receipt.' }, { status: 500 })
  }
}
