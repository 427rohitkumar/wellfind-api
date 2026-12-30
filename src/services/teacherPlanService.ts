import crypto from 'crypto'
import type { Payload } from 'payload'
import { createOrder, getRazorpayConfig, verifyCheckoutSignature } from '@/lib/razorpay'
import { phoneLookupKey } from '@/lib/phoneOtp'

export type TeacherPlanType = '6_months' | '1_year'

export const TEACHER_PLANS: Record<TeacherPlanType, { amountInr: number; days: number; label: string }> = {
  '6_months': { amountInr: 299, days: 90, label: '3 Months Plan' },
  '1_year': { amountInr: 499, days: 180, label: '6 Months Plan' },
}

export async function findTeacherProfileForUser(payload: Payload, user: any) {
  const byUser = await (payload as any).find({
    collection: 'teacher-profiles',
    where: { user: { equals: user.id } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  if (byUser.docs.length > 0) return byUser.docs[0]

  const phone = String(user.phone ?? '').trim()
  if (phone) {
    const tail10 = phoneLookupKey(phone)
    const byPhone = await (payload as any).find({
      collection: 'teacher-profiles',
      where: {
        or: [
          { mobile: { equals: phone } },
          ...(tail10.length === 10 ? [{ mobile: { like: tail10 } }] : []),
        ],
      },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    if (byPhone.docs.length > 0) return byPhone.docs[0]
  }
  return null
}

export async function createTeacherPlanOrder(payload: Payload, user: any, rawPlanType: string) {
  const planType: TeacherPlanType = rawPlanType === '1_year' ? '1_year' : '6_months'
  const plan = TEACHER_PLANS[planType]
  const profile = await findTeacherProfileForUser(payload, user)
  if (!profile) {
    throw new Error('Please save your teacher onboarding profile first.')
  }

  const rz = getRazorpayConfig()
  if (!rz.configured || !rz.keyId) {
    return {
      mode: 'test_bypass' as const,
      planType,
      amountInr: plan.amountInr,
      label: plan.label,
      orderId: `test_order_${crypto.randomBytes(6).toString('hex')}`,
    }
  }

  const order = await createOrder({
    amountPaise: plan.amountInr * 100,
    receipt: `wf_tpl_${profile.id}_${Date.now()}`,
    notes: {
      teacherProfileId: String(profile.id),
      planType,
    },
  })

  return {
    mode: 'razorpay' as const,
    keyId: rz.keyId,
    planType,
    amountInr: plan.amountInr,
    label: plan.label,
    orderId: order.id,
  }
}

export async function verifyTeacherPlanPayment(
  payload: Payload,
  user: any,
  input: {
    planType: string
    orderId?: string
    paymentId?: string
    signature?: string
  },
) {
  const planType: TeacherPlanType = input.planType === '1_year' ? '1_year' : '6_months'
  const plan = TEACHER_PLANS[planType]
  const profile = await findTeacherProfileForUser(payload, user)
  if (!profile) {
    throw new Error('Teacher profile not found.')
  }

  const rz = getRazorpayConfig()
  if (rz.configured) {
    const ok = verifyCheckoutSignature(
      String(input.orderId ?? ''),
      String(input.paymentId ?? ''),
      String(input.signature ?? ''),
    )
    if (!ok) {
      throw new Error('Payment signature verification failed.')
    }
  }

  const now = new Date()
  const expiresAt = new Date(now.getTime() + plan.days * 24 * 60 * 60 * 1000)

  const updated = await (payload as any).update({
    collection: 'teacher-profiles',
    id: profile.id,
    data: {
      planType,
      isLiveOnMap: true,
      approvalStatus: 'approved',
      approvedAt: now.toISOString(),
      registrationFee: {
        ...(profile.registrationFee || {}),
        status: 'paid',
        amount: plan.amountInr,
        currency: 'INR',
        year: now.getFullYear(),
        paymentDate: now.toISOString(),
        expiresAt: expiresAt.toISOString(),
        transactionRef: input.paymentId || input.orderId || `WF-${Date.now()}`,
      },
    },
    overrideAccess: true,
  })

  return {
    message: 'Plan activated! You are now live on the Parent Teacher Map.',
    profile: updated,
  }
}
