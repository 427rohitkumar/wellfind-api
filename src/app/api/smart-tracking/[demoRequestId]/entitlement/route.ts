import { getPayload } from 'payload'
import config from '@/payload.config'
import { notifyUsers } from '@/services/notificationService'
import {
  computeSmartTrackingEntitlement,
  generateReceiptNumber,
  normalizeDemoDates,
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

  const paymentsRes = await (payload as any).find({
    collection: 'tuition-fee-payments',
    where: { demoRequest: { equals: Number(access.data.demoRequest.id) } },
    limit: 60,
    depth: 0,
    overrideAccess: true,
  })
  const entitlement = computeSmartTrackingEntitlement(
    access.data.demoRequest,
    access.data.teacherProfile,
    paymentsRes.docs ?? [],
  )
  return Response.json({ entitlement })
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
    const drId = Number(demoRequest.id)
    const body = (await request.json().catch(() => ({}))) as {
      action?:
        | 'request_upgrade'
        | 'accept_upgrade'
        | 'activate'
        | 'pay_advance_online'
        | 'pause'
        | 'decline_upgrade'
        | 'set_demo_days'
        | 'add_demo_date'
        | 'remove_demo_date'
        | 'set_demo_dates'
        | 'set_study_start_date'
        | 'set_class_timing'
        | 'switch_mode'
        | 'set_teacher_offer'
      preferredSlot?: string
      demoDate?: string
      demoDates?: string[]
      targetMode?: 'basic' | 'smart'
      teacherOffersSmartTracking?: boolean
      payProratedOnly?: boolean
      referenceNote?: string
      demoDays?: number
      classStartedAt?: string
    }
    const action = body.action
    const nowIso = new Date().toISOString()

    const paymentsRes = await (payload as any).find({
      collection: 'tuition-fee-payments',
      where: { demoRequest: { equals: drId } },
      limit: 60,
      depth: 0,
      overrideAccess: true,
    })
    const existingPayments = paymentsRes.docs ?? []
    const current = computeSmartTrackingEntitlement(demoRequest, teacherProfile, existingPayments)

    if (action === 'set_teacher_offer') {
      if (role !== 'teacher' && role !== 'admin') {
        return Response.json({ error: 'Only the tutor can update this option.' }, { status: 403 })
      }
      const offers = Boolean(body.teacherOffersSmartTracking)
      const updated = await (payload as any).update({
        collection: 'demo-requests',
        id: drId,
        data: { teacherOffersSmartTracking: offers },
        overrideAccess: true,
      })
      return Response.json({
        message: offers
          ? 'Smart Tracking option enabled for this student.'
          : 'Smart Tracking option disabled for this student.',
        entitlement: computeSmartTrackingEntitlement(updated, teacherProfile, existingPayments),
      })
    }

    if (action === 'switch_mode') {
      const targetMode = body.targetMode === 'smart' ? 'smart' : body.targetMode === 'basic' ? 'basic' : null
      if (!targetMode) {
        return Response.json({ error: 'targetMode must be basic or smart.' }, { status: 400 })
      }
      if (targetMode === 'basic' && current.enabled && current.status === 'active' && !current.cancellationWindow.canCancelNow) {
        return Response.json(
          { error: current.cancellationWindow.message },
          { status: 400 },
        )
      }
      if (targetMode === 'smart' && role === 'parent' && current.teacherOffersSmartTracking === false) {
        return Response.json(
          { error: 'Tutor has not enabled Smart Tracking for this student.' },
          { status: 400 },
        )
      }

      const nextBaseFee = current.baseMonthlyFee
      const nextAddon = current.monthlyAddonFee
      const nextAgreedFee = targetMode === 'smart' ? nextBaseFee + nextAddon : nextBaseFee

      const updated = await (payload as any).update({
        collection: 'demo-requests',
        id: drId,
        data: {
          trackingMode: targetMode,
          baseMonthlyFee: nextBaseFee,
          agreedMonthlyFee: nextAgreedFee,
          smartTrackingFee: nextAddon,
          smartTrackingSwitchedAt: nowIso,
          ...(targetMode === 'basic'
            ? {
                smartTrackingEnabled: false,
                smartTrackingStatus: 'inactive',
                smartTrackingRequestedBy: 'none',
              }
            : {
                smartTrackingRequestedBy: role === 'teacher' ? 'teacher' : 'parent',
                smartTrackingRequestedAt: nowIso,
              }),
        },
        overrideAccess: true,
      })

      const otherUserId = role === 'parent' ? teacherUserId : parentUserId
      if (otherUserId) {
        await notifyUsers(payload, [otherUserId], {
          type: 'smart_tracking_mode_switched',
          title: targetMode === 'smart' ? 'Switched to Smart Tracking' : 'Switched to Normal Study',
          body: targetMode === 'smart'
            ? `Smart Tracking enabled. Prorated add-on for ${current.proration.remainingDays} remaining days: ₹${current.proration.proratedAddonFee} (cycle ends ${current.proration.cycleEndDate}).`
            : 'Tuition switched to Normal Study. Monthly fee is now paid directly to the teacher via QR code.',
          entityType: 'demo-requests',
          entityId: drId,
          screen: role === 'parent' ? `/(app)/tracking/${drId}` : `/parent/tracking/${drId}`,
          dedupeKey: `st_mode:${drId}:${targetMode}:${Date.now()}`,
        })
      }

      const nextEnt = computeSmartTrackingEntitlement(updated, teacherProfile, existingPayments)
      return Response.json({
        message: targetMode === 'smart'
          ? (nextEnt.proration.isProrated
              ? `Switched to Smart Tracking. Add-on for ${nextEnt.proration.remainingDays}/${nextEnt.proration.totalCycleDays} remaining days is ₹${nextEnt.proration.proratedAddonFee}.`
              : `Switched to Smart Tracking. Complete online payment via Wellfind to unlock.`)
          : 'Switched to Normal Study. Direct QR payment to teacher is now active.',
        entitlement: nextEnt,
      })
    }

    if (action === 'request_upgrade') {
      const requestedBy = role === 'parent' ? 'parent' : 'teacher'
      const updated = await (payload as any).update({
        collection: 'demo-requests',
        id: drId,
        data: {
          smartTrackingRequestedBy: requestedBy,
          smartTrackingRequestedAt: nowIso,
        },
        overrideAccess: true,
      })

      const targetId = requestedBy === 'teacher' ? parentUserId : teacherUserId
      const screen = requestedBy === 'teacher' ? `/parent/tracking/${drId}` : `/(app)/tracking/${drId}`
      const p = current.proration
      const bodyText = requestedBy === 'teacher'
        ? (p.isProrated
            ? `Your tutor requested to switch to Smart Tracking (+₹${p.proratedAddonFee} for ${p.remainingDays} remaining days until ${p.cycleEndDate}). Accept to proceed.`
            : `Your tutor requested to switch to Smart Tracking (₹${current.smartMonthlyTotal.toLocaleString('en-IN')}/mo via Wellfind). Accept to proceed.`)
        : 'Parent requested to switch this tuition to Smart Tracking. Open Student Details to accept.'

      await notifyUsers(payload, [targetId], {
        type: 'smart_tracking_switch_requested',
        title: requestedBy === 'teacher' ? 'Smart Tracking Request from Tutor' : 'Smart Tracking Request from Parent',
        body: bodyText,
        entityType: 'demo-requests',
        entityId: drId,
        screen,
        dedupeKey: `st_req:${drId}:${requestedBy}:${Date.now()}`,
      })

      return Response.json({
        message: requestedBy === 'teacher'
          ? 'Switch request sent to parent for confirmation.'
          : 'Switch request sent to tutor for confirmation.',
        entitlement: computeSmartTrackingEntitlement(updated, teacherProfile, existingPayments),
      })
    }

    if (action === 'accept_upgrade') {
      const reqBy = current.requestedBy
      if (reqBy === 'none') {
        return Response.json({ error: 'No pending Smart Tracking switch request.' }, { status: 400 })
      }
      if (role !== 'admin' && reqBy === role) {
        return Response.json(
          { error: 'Waiting for the opposite side to confirm this switch request.' },
          { status: 403 },
        )
      }

      const nextBaseFee = current.baseMonthlyFee
      const nextAddon = current.monthlyAddonFee
      const nextAgreedFee = nextBaseFee + nextAddon
      const p = current.proration

      const updated = await (payload as any).update({
        collection: 'demo-requests',
        id: drId,
        data: {
          trackingMode: 'smart',
          baseMonthlyFee: nextBaseFee,
          agreedMonthlyFee: nextAgreedFee,
          smartTrackingFee: nextAddon,
          smartTrackingSwitchedAt: nowIso,
          smartTrackingRequestedBy: 'none',
          smartTrackingEnabled: false,
          smartTrackingStatus: 'inactive',
        },
        overrideAccess: true,
      })

      const paySummary = p.isProrated
        ? `Pay ₹${p.proratedAddonFee} extra for ${p.remainingDays} remaining days until ${p.cycleEndDate} to unlock Smart Tracking.`
        : `Pay ₹${nextAgreedFee.toLocaleString('en-IN')} online via Wellfind to unlock Smart Tracking.`

      await notifyUsers(payload, [parentUserId], {
        type: 'smart_tracking_switch_accepted',
        title: 'Smart Tracking Accepted · Ready to Pay',
        body: paySummary,
        entityType: 'demo-requests',
        entityId: drId,
        screen: `/parent/tracking/${drId}`,
        dedupeKey: `st_acc:${drId}:${Date.now()}`,
      })
      if (role === 'parent') {
        await notifyUsers(payload, [teacherUserId], {
          type: 'smart_tracking_switch_accepted',
          title: 'Parent Accepted Smart Tracking',
          body: 'Parent accepted the switch. Smart Tracking unlocks once online payment is completed.',
          entityType: 'demo-requests',
          entityId: drId,
          screen: `/(app)/tracking/${drId}`,
          dedupeKey: `st_acc_t:${drId}:${Date.now()}`,
        })
      }

      return Response.json({
        message: role === 'parent'
          ? `Accepted! ${paySummary}`
          : 'Accepted! Parent can now complete online payment to unlock Smart Tracking.',
        entitlement: computeSmartTrackingEntitlement(updated, teacherProfile, existingPayments),
      })
    }

    if (action === 'set_demo_dates') {
      const next = normalizeDemoDates(body.demoDates)
      const rawDays = Number(body.demoDays)
      const nextDemoDays = rawDays === 1 || rawDays === 2 || rawDays === 3 ? rawDays : undefined
      const updated = await (payload as any).update({
        collection: 'demo-requests',
        id: drId,
        data: {
          demoDatesCompleted: next,
          ...(nextDemoDays ? { demoDays: nextDemoDays } : {}),
        },
        overrideAccess: true,
      })
      return Response.json({
        message: next.length > 0
          ? `Demo dates saved (${next.length} day${next.length > 1 ? 's' : ''}).`
          : 'Demo dates cleared.',
        entitlement: computeSmartTrackingEntitlement(updated, teacherProfile, existingPayments),
      })
    }

    if (action === 'add_demo_date' || action === 'remove_demo_date') {
      const dateStr = String(body.demoDate ?? '').trim().slice(0, 10)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || !Number.isFinite(Date.parse(`${dateStr}T00:00:00Z`))) {
        return Response.json({ error: 'Demo date must be a valid YYYY-MM-DD date.' }, { status: 400 })
      }
      const existing = normalizeDemoDates(demoRequest.demoDatesCompleted)
      const next = action === 'add_demo_date'
        ? Array.from(new Set([...existing, dateStr])).sort()
        : existing.filter(d => d !== dateStr)

      const updated = await (payload as any).update({
        collection: 'demo-requests',
        id: drId,
        data: { demoDatesCompleted: next },
        overrideAccess: true,
      })

      return Response.json({
        message: action === 'add_demo_date'
          ? `Demo marked for ${dateStr}. Total demos: ${next.length}.`
          : `Removed demo date ${dateStr}. Total demos: ${next.length}.`,
        entitlement: computeSmartTrackingEntitlement(updated, teacherProfile, existingPayments),
      })
    }

    if (action === 'set_study_start_date') {
      const raw = String(body.classStartedAt ?? '').trim()
      const iso = raw.includes('T') ? raw : `${raw}T00:00:00.000Z`
      if (!raw || !Number.isFinite(Date.parse(iso))) {
        return Response.json({ error: 'Please provide a valid study start date (YYYY-MM-DD).' }, { status: 400 })
      }
      const updated = await (payload as any).update({
        collection: 'demo-requests',
        id: drId,
        data: { classStartedAt: new Date(iso).toISOString() },
        overrideAccess: true,
      })
      const nextEnt = computeSmartTrackingEntitlement(updated, teacherProfile, existingPayments)
      return Response.json({
        message: `Study start date set to ${nextEnt.billingCycle.cycleStartDate}. Next due: ${nextEnt.billingCycle.nextDueDate}.`,
        entitlement: nextEnt,
      })
    }

    if (action === 'set_class_timing') {
      const slot = String(body.preferredSlot ?? '').trim().slice(0, 80)
      if (!slot) {
        return Response.json({ error: 'Please select a valid class timing.' }, { status: 400 })
      }
      const updated = await (payload as any).update({
        collection: 'demo-requests',
        id: drId,
        data: { preferredSlot: slot },
        overrideAccess: true,
      })
      const targetId = role === 'parent' ? teacherUserId : parentUserId
      if (targetId) {
        await notifyUsers(payload, [targetId], {
          type: 'class_timing_updated',
          title: 'Class Timing Updated',
          body: `Class timing is now set to ${slot}. Reminder will arrive 10 minutes before start.`,
          entityType: 'demo-requests',
          entityId: drId,
          screen: role === 'parent' ? `/(app)/tracking/${drId}` : `/parent/tracking/${drId}`,
          dedupeKey: `class_timing:${drId}:${Date.now()}`,
        })
      }
      return Response.json({
        message: `Class timing saved: ${slot}`,
        preferredSlot: slot,
        entitlement: computeSmartTrackingEntitlement(updated, teacherProfile, existingPayments),
      })
    }

    if (action === 'set_demo_days') {
      if (role !== 'teacher' && role !== 'admin') {
        return Response.json({ error: 'Only the tutor can adjust demo days.' }, { status: 403 })
      }
      const d = Number(body.demoDays)
      if (d !== 1 && d !== 2 && d !== 3) {
        return Response.json({ error: 'Demo days must be 1, 2, or 3.' }, { status: 400 })
      }
      const updated = await (payload as any).update({
        collection: 'demo-requests',
        id: drId,
        data: { demoDays: d },
        overrideAccess: true,
      })
      return Response.json({
        message: `Demo period updated to ${d} day${d > 1 ? 's' : ''}.`,
        entitlement: computeSmartTrackingEntitlement(updated, teacherProfile, existingPayments),
      })
    }

    if (action === 'pay_advance_online' || action === 'activate') {
      if (role !== 'parent' && role !== 'admin') {
        return Response.json(
          { error: 'Advance online payment must be completed by the parent/student via Wellfind.' },
          { status: 403 },
        )
      }

      // Parent can choose exact learning start date when paying — that locks in the recurring monthly cycle anchor.
      const chosenStartIso = body.classStartedAt && Number.isFinite(Date.parse(body.classStartedAt))
        ? new Date(body.classStartedAt).toISOString()
        : (demoRequest.classStartedAt || nowIso)
      const anchoredEntitlement = computeSmartTrackingEntitlement(
        { ...demoRequest, classStartedAt: chosenStartIso },
        teacherProfile,
        existingPayments,
      )
      const amountPaid = anchoredEntitlement.proration.isProrated
        ? anchoredEntitlement.baseMonthlyFee + anchoredEntitlement.proration.proratedAddonFee
        : (anchoredEntitlement.finalMonthlyFee > 0 ? anchoredEntitlement.finalMonthlyFee : 0)
      const cycleMonthKey = anchoredEntitlement.billingCycle.cycleStartDate.slice(0, 7)
      const receiptNumber = generateReceiptNumber(cycleMonthKey, drId)

      // Record full advance online Wellfind payment (payout to teacher is handled by Wellfind on cycle).
      const payment = await (payload as any).create({
        collection: 'tuition-fee-payments',
        data: {
          demoRequest: drId,
          teacherUser: teacherUserId,
          parentUser: parentUserId,
          monthKey: cycleMonthKey,
          confirmedClasses: 0,
          expectedClasses: 0,
          agreedMonthlyFee: amountPaid,
          amountDue: 0,
          amountPaid,
          paymentMethod: 'online',
          status: 'paid',
          receiptNumber,
          referenceNote: body.referenceNote
            ? String(body.referenceNote).slice(0, 300)
            : (anchoredEntitlement.proration.isProrated
                ? `Full advance payment via Wellfind (base ₹${anchoredEntitlement.baseMonthlyFee} + prorated Smart add-on ₹${anchoredEntitlement.proration.proratedAddonFee} for ${anchoredEntitlement.proration.remainingDays}/${anchoredEntitlement.proration.totalCycleDays} days until ${anchoredEntitlement.proration.cycleEndDate})`
                : `Advance online payment via Wellfind (${anchoredEntitlement.billingCycle.cycleStartDate} to ${anchoredEntitlement.billingCycle.cycleEndDate})`),
          paidAt: nowIso,
          markedByRole: 'parent',
          parentConfirmed: true,
          parentConfirmedAt: nowIso,
          teacherConfirmed: true,
          teacherConfirmedAt: nowIso,
        },
        overrideAccess: true,
      })

      const updated = await (payload as any).update({
        collection: 'demo-requests',
        id: drId,
        data: {
          classStartedAt: chosenStartIso,
          trackingMode: 'smart',
          baseMonthlyFee: anchoredEntitlement.baseMonthlyFee,
          smartTrackingEnabled: true,
          smartTrackingStatus: 'active',
          smartTrackingActivatedAt: nowIso,
          smartTrackingRequestedBy: 'none',
        },
        overrideAccess: true,
      })

      await notifyUsers(payload, [teacherUserId], {
        type: 'smart_tracking_activated',
        title: 'Advance Fee Paid · Learning Unlocked',
        body: `Parent paid ₹${amountPaid.toLocaleString('en-IN')} online via Wellfind. Learning cycle: ${anchoredEntitlement.billingCycle.cycleStartDate} to ${anchoredEntitlement.billingCycle.cycleEndDate}.`,
        entityType: 'demo-requests',
        entityId: drId,
        screen: `/(app)/tracking/${drId}`,
        dedupeKey: `st_paid:${payment.id}`,
      })

      return Response.json({
        message: `Payment confirmed! Cycle anchored from ${anchoredEntitlement.billingCycle.cycleStartDate}.`,
        payment,
        entitlement: computeSmartTrackingEntitlement(updated, teacherProfile, [...existingPayments, payment]),
      })
    }

    if (action === 'decline_upgrade') {
      const prevRequestedBy = current.requestedBy
      const updated = await (payload as any).update({
        collection: 'demo-requests',
        id: drId,
        data: { smartTrackingRequestedBy: 'none' },
        overrideAccess: true,
      })

      if (prevRequestedBy === 'teacher' && role !== 'teacher' && teacherUserId) {
        await notifyUsers(payload, [teacherUserId], {
          type: 'smart_tracking_switch_declined',
          title: 'Smart Tracking Request Declined',
          body: 'Parent declined your request to switch to Smart Tracking. Tuition will continue on Normal Study (Base Plan).',
          entityType: 'demo-requests',
          entityId: drId,
          screen: `/(app)/tracking/${drId}`,
          dedupeKey: `st_dec_t:${drId}:${Date.now()}`,
        })
      }
      else if (prevRequestedBy === 'parent' && role !== 'parent' && parentUserId) {
        await notifyUsers(payload, [parentUserId], {
          type: 'smart_tracking_switch_declined',
          title: 'Smart Tracking Request Declined',
          body: 'Your tutor declined the request to switch to Smart Tracking. Tuition will continue on Normal Study (Base Plan).',
          entityType: 'demo-requests',
          entityId: drId,
          screen: `/parent/tracking/${drId}`,
          dedupeKey: `st_dec_p:${drId}:${Date.now()}`,
        })
      }

      return Response.json({
        message: 'Smart Tracking request declined.',
        entitlement: computeSmartTrackingEntitlement(updated, teacherProfile, existingPayments),
      })
    }

    if (action === 'pause') {
      const updated = await (payload as any).update({
        collection: 'demo-requests',
        id: drId,
        data: { smartTrackingEnabled: false, smartTrackingStatus: 'paused' },
        overrideAccess: true,
      })
      return Response.json({
        message: 'Smart Tracking paused for this student.',
        entitlement: computeSmartTrackingEntitlement(updated, teacherProfile, existingPayments),
      })
    }

    return Response.json({ error: 'Invalid action.' }, { status: 400 })
  } catch (err) {
    console.error('[smart-tracking/entitlement] POST error:', err)
    return Response.json({ error: 'Could not process Smart Tracking payment.' }, { status: 500 })
  }
}
