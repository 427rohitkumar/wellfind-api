import { getPayload } from 'payload'
import config from '@/payload.config'
import { notifyUsers } from '@/services/notificationService'
import { findTeacherProfileForUser } from '@/services/teacherPlanService'

export async function OPTIONS(): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'PATCH, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With',
    },
  })
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    if (!user) return Response.json({ error: 'Authentication required.' }, { status: 401 })

    const { id } = await context.params
    const reqId = Number(id)
    if (!Number.isFinite(reqId) || reqId <= 0) {
      return Response.json({ error: 'Invalid request id.' }, { status: 400 })
    }

    const doc = await (payload as any).findByID({
      collection: 'demo-requests',
      id: reqId,
      depth: 0,
      overrideAccess: true,
    }).catch(() => null)

    if (!doc) {
      return Response.json({ error: 'Tuition record not found.' }, { status: 404 })
    }

    const parentUserId = typeof doc.parentUser === 'object' ? doc.parentUser?.id : doc.parentUser
    const teacherUserId = typeof doc.teacherUser === 'object' ? doc.teacherUser?.id : doc.teacherUser
    const isParentOwner = Number(parentUserId) === Number(user.id)
    let isTeacherOwner = Number(teacherUserId) === Number(user.id)

    if (!isTeacherOwner) {
      const profile = await findTeacherProfileForUser(payload, user).catch(() => null)
      const docTeacherId = typeof doc.teacher === 'object' ? doc.teacher?.id : doc.teacher
      if (profile && Number(profile.id) === Number(docTeacherId)) {
        isTeacherOwner = true
      }
    }

    if (!isParentOwner && !isTeacherOwner) {
      return Response.json({ error: 'You do not have access to update this tuition.' }, { status: 403 })
    }

    if (doc.bookingStatus !== 'confirmed') {
      return Response.json({ error: 'Tuition must be confirmed before updating start date or final fee.' }, { status: 400 })
    }

    const body = await request.json().catch(() => ({}))
    const patch: Record<string, unknown> = {}

    if (body.classStartedAt !== undefined) {
      const ms = Date.parse(String(body.classStartedAt))
      if (!Number.isFinite(ms)) {
        return Response.json({ error: 'Invalid class start date.' }, { status: 400 })
      }
      patch.classStartedAt = new Date(ms).toISOString()
    }

    if (body.agreedMonthlyFee !== undefined) {
      const fee = Number(body.agreedMonthlyFee)
      if (!Number.isFinite(fee) || fee <= 0) {
        return Response.json({ error: 'Final monthly fee must be greater than 0.' }, { status: 400 })
      }
      patch.agreedMonthlyFee = Math.round(fee)
      if (isParentOwner) {
        patch.parentFeeConfirmed = true
        patch.parentFeeConfirmedAt = new Date().toISOString()
      } else {
        patch.parentFeeConfirmed = false
        patch.parentFeeConfirmedAt = null
      }
    }

    if (Object.keys(patch).length === 0) {
      return Response.json({ error: 'Nothing to update.' }, { status: 400 })
    }

    const updated = await (payload as any).update({
      collection: 'demo-requests',
      id: doc.id,
      data: patch,
      overrideAccess: true,
    })

    const otherUserId = isParentOwner ? teacherUserId : parentUserId
    if (otherUserId) {
      const parts: string[] = []
      if (patch.classStartedAt) {
        parts.push(`Class start date updated to ${new Date(String(patch.classStartedAt)).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`)
      }
      if (patch.agreedMonthlyFee) {
        parts.push(`Final monthly fee updated to ₹${patch.agreedMonthlyFee}`)
      }
      await notifyUsers(payload, [otherUserId], {
        type: 'tuition_details_updated',
        title: 'Tuition Details Updated',
        body: parts.join(' • '),
      }).catch(() => undefined)
    }

    return Response.json({
      message: 'Tuition details updated.',
      request: {
        id: updated.id,
        classStartedAt: updated.classStartedAt || null,
        agreedMonthlyFee: updated.agreedMonthlyFee ?? null,
      },
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to update tuition details.'
    return Response.json({ error: message }, { status: 500 })
  }
}
