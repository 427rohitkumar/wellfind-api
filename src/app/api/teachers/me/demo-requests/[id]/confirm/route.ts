import { getPayload } from 'payload'
import config from '@/payload.config'
import { extractRoles } from '@/lib/auth'
import { findTeacherProfileForUser } from '@/services/teacherPlanService'
import { computeTeacherFeeBreakdown, formatDemoRequestForTeacher } from '@/services/demoRequestService'
import { notifyUsers } from '@/services/notificationService'

export async function OPTIONS(): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With',
    },
  })
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    if (!user) return Response.json({ error: 'Authentication required.' }, { status: 401 })

    const roles = extractRoles((user as any).roles, (user as any).role)
    if (!roles.includes('teacher') && !roles.includes('super_admin')) {
      return Response.json({ error: 'Teacher access required.' }, { status: 403 })
    }

    const { id } = await context.params
    const requestId = Number(id)
    if (!Number.isFinite(requestId) || requestId <= 0) {
      return Response.json({ error: 'Invalid demo request id.' }, { status: 400 })
    }

    const profile = await findTeacherProfileForUser(payload, user)
    if (!profile) {
      return Response.json({ error: 'Teacher profile not found.' }, { status: 404 })
    }

    const existing = await (payload as any).findByID({
      collection: 'demo-requests',
      id: requestId,
      depth: 1,
      overrideAccess: true,
    }).catch(() => null)

    const teacherRefId = typeof existing?.teacher === 'object' ? existing?.teacher?.id : existing?.teacher
    if (!existing || teacherRefId !== profile.id) {
      return Response.json({ error: 'Demo request not found.' }, { status: 404 })
    }
    if (existing.status !== 'accepted') {
      return Response.json({ error: 'Accept the demo request first.' }, { status: 400 })
    }

    const body = await request.json().catch(() => ({}))
    const nextBooking = body.action === 'confirm' ? 'confirmed' : body.action === 'decline' ? 'declined' : null
    if (!nextBooking) {
      return Response.json({ error: 'Action must be confirm or decline.' }, { status: 400 })
    }

    const reqObj = typeof existing.requirement === 'object' ? existing.requirement : null
    const feeBreakdown = computeTeacherFeeBreakdown(profile, reqObj)
    const addonFee = Number(profile?.saasAddonFee) > 0 ? Math.round(Number(profile.saasAddonFee)) : 200
    const offersSmart = body.teacherOffersSmartTracking !== false
    const existingMode: 'basic' | 'smart' = existing.trackingMode === 'smart' ? 'smart' : 'basic'
    const explicitMode: 'basic' | 'smart' | null =
      body.trackingMode === 'smart' ? 'smart' : body.trackingMode === 'basic' ? 'basic' : null
    const requestedMode: 'basic' | 'smart' = (explicitMode ?? existingMode) === 'smart' && offersSmart ? 'smart' : 'basic'
    const rawFee = Number(body.agreedMonthlyFee)
    const enteredBaseFee = Number.isFinite(rawFee) && rawFee > 0
      ? Math.round(rawFee)
      : (typeof existing.agreedMonthlyFee === 'number' && existing.agreedMonthlyFee > 0
          ? Math.round(existing.agreedMonthlyFee)
          : (typeof existing.baseMonthlyFee === 'number' && existing.baseMonthlyFee > 0
              ? Math.round(existing.baseMonthlyFee)
              : feeBreakdown.baseMonthlyFee))
    const finalFee = nextBooking === 'confirmed' && enteredBaseFee !== null
      ? (explicitMode === null && existingMode === 'smart' && Number.isFinite(rawFee) && rawFee > 0
          ? enteredBaseFee
          : (requestedMode === 'smart' ? enteredBaseFee + addonFee : enteredBaseFee))
      : null

    const updated = await (payload as any).update({
      collection: 'demo-requests',
      id: existing.id,
      data: {
        bookingStatus: nextBooking,
        ...(nextBooking === 'confirmed'
          ? {
              confirmedAt: new Date().toISOString(),
              baseMonthlyFee: enteredBaseFee,
              trackingMode: requestedMode,
              teacherOffersSmartTracking: offersSmart,
              smartTrackingFee: addonFee,
              ...(finalFee ? { agreedMonthlyFee: finalFee } : {}),
              parentFeeConfirmed: false,
              parentFeeConfirmedAt: null,
            }
          : {}),
      },
      depth: 1,
      overrideAccess: true,
    })

    const parentUserId = typeof updated?.parentUser === 'object' ? updated?.parentUser?.id : updated?.parentUser
    if (parentUserId) {
      const feeMsg = finalFee ? ` at ₹${finalFee.toLocaleString('en-IN')}/month` : ''
      await notifyUsers(payload, [parentUserId], {
        type: `tuition_${nextBooking}`,
        title: nextBooking === 'confirmed' ? 'Tuition Confirmed!' : 'Booking Declined',
        body: nextBooking === 'confirmed'
          ? `${profile.name || 'Your teacher'} confirmed classes${feeMsg}. Open My Tutor to confirm the fee.`
          : `${profile.name || 'The teacher'} declined the booking request.`,
        entityType: 'demo-requests',
        entityId: updated.id,
        screen: nextBooking === 'confirmed' ? '/parent/tutor' : '/parent/requests',
        dedupeKey: `demo-confirm-${updated.id}-${nextBooking}`,
      })
    }

    return Response.json({
      message: nextBooking === 'confirmed' ? 'Tuition confirmed! Student added to My Students.' : 'Booking declined.',
      request: formatDemoRequestForTeacher(updated, profile),
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to confirm tuition.'
    return Response.json({ error: message }, { status: 400 })
  }
}
