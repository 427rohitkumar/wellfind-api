import { getPayload } from 'payload'
import config from '@/payload.config'
import {  } from '@/lib/auth'
import { canAccessRequest, resolveActiveRole, userAssignedRoles } from '@/lib/permissions'

/**
 * GET /api/teachers/:id
 * Retrieve a single teacher profile. super_admin only.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const { id } = await params
    const payload = await getPayload({ config })

    const authResult = await (payload as any).auth({
      req: request as unknown as { headers: Headers },
      headers: request.headers,
    })
    const { user } = authResult

    if (!canAccessRequest(user, request)) {
      return Response.json({ error: 'Super admin access required.' }, { status: 403 })
    }

    const doc = await payload.findByID({
      collection: 'teacher-profiles',
      id,
      depth: 2,
    })

    if (!doc) {
      return Response.json({ error: 'Teacher profile not found.' }, { status: 404 })
    }

    const enqId =
      typeof doc.teacherEnquiry === 'object' && doc.teacherEnquiry !== null
        ? (doc.teacherEnquiry as { id?: number | string }).id
        : doc.teacherEnquiry
    let registrationPaymentMeta: Record<string, unknown> | null = null
    if (enqId) {
      const payRes = await payload.find({
        collection: 'payments',
        where: {
          and: [
            { teacherEnquiry: { equals: enqId } },
            { category: { equals: 'teacher_registration' } },
            { status: { equals: 'paid' } },
          ],
        },
        sort: '-paidAt',
        limit: 1,
        depth: 0,
        overrideAccess: true,
      })
      const p = payRes.docs?.[0] as unknown as Record<string, unknown> | undefined
      if (p) {
        registrationPaymentMeta = {
          mode: p.mode || 'live',
          gateway: p.gateway || 'razorpay',
          method: p.method || null,
          razorpayPaymentId: p.razorpayPaymentId || null,
          paidAt: p.paidAt || null,
        }
      }
    }

    return Response.json({ ...doc, registrationPaymentMeta })
  } catch (err: unknown) {
    return Response.json(
      { error: err instanceof Error ? err.message : 'Failed to retrieve teacher profile.' },
      { status: 500 },
    )
  }
}

/**
 * PATCH /api/teachers/:id
 * Update a teacher profile. super_admin only.
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const { id } = await params
    const payload = await getPayload({ config })

    const authResult = await (payload as any).auth({
      req: request as unknown as { headers: Headers },
      headers: request.headers,
    })
    const { user } = authResult

    if (!canAccessRequest(user, request)) {
      return Response.json({ error: 'Super admin access required.' }, { status: 403 })
    }

    const body = await request.json()
    const updated = await payload.update({
      collection: 'teacher-profiles',
      id,
      data: body,
    })

    // Keep linked teacher-enquiry registrationFee / isTestRecord in sync when updated from TeacherDetail
    const enqId =
      typeof updated.teacherEnquiry === 'object' && updated.teacherEnquiry !== null
        ? (updated.teacherEnquiry as { id?: number | string }).id
        : updated.teacherEnquiry
    if (enqId && (body.registrationFee || body.isTestRecord !== undefined)) {
      const enq = await payload.findByID({
        collection: 'teacher-enquiries',
        id: enqId,
        depth: 0,
        disableErrors: true,
        overrideAccess: true,
      })
      if (enq) {
        const prevFee = ((enq as unknown as Record<string, unknown>).registrationFee ?? {}) as Record<string, unknown>
        await payload.update({
          collection: 'teacher-enquiries',
          id: enqId,
          data: {
            ...(body.isTestRecord !== undefined ? { isTestRecord: Boolean(body.isTestRecord) } : {}),
            ...(body.registrationFee
              ? {
                  registrationFee: {
                    ...prevFee,
                    isTestModePayment: Boolean(body.registrationFee.isTestModePayment),
                    ...(body.registrationFee.recoveryMode ? { recoveryMode: body.registrationFee.recoveryMode } : {}),
                  },
                }
              : {}),
          } as Record<string, unknown>,
          overrideAccess: true,
        }).catch(() => undefined)
      }
    }

    return Response.json(updated)
  } catch (err: unknown) {
    return Response.json(
      { error: err instanceof Error ? err.message : 'Failed to update teacher profile.' },
      { status: 500 },
    )
  }
}

async function deleteIds(p: any, collection: string, ids: number[]) {
  const unique = Array.from(new Set(ids.filter((n) => Number.isFinite(n) && n > 0)))
  for (const docId of unique) {
    await p.delete({ collection, id: docId, overrideAccess: true }).catch(() => undefined)
  }
  return unique.length
}

/**
 * DELETE /api/teachers/:id
 * Permanently hard-delete a teacher and all linked records. Strictly super_admin only.
 */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const { id } = await params
    const payload = await getPayload({ config })
    const p = payload as any

    const authResult = await p.auth({
      req: request as unknown as { headers: Headers },
      headers: request.headers,
    })
    const { user } = authResult

    if (!user || !userAssignedRoles(user).includes('super_admin') || resolveActiveRole(user, request) !== 'super_admin') {
      return Response.json({ error: 'Only Super Admin can permanently delete a teacher.' }, { status: 403 })
    }

    const teacherDoc = await p.findByID({
      collection: 'teacher-profiles',
      id,
      depth: 0,
      overrideAccess: true,
    }).catch(() => null)
    if (!teacherDoc) {
      return Response.json({ error: 'Teacher profile not found.' }, { status: 404 })
    }

    const teacherId = Number(teacherDoc.id)
    const userId = typeof teacherDoc.user === 'object' && teacherDoc.user !== null
      ? Number(teacherDoc.user.id)
      : Number(teacherDoc.user || 0)
    const enqId = typeof teacherDoc.teacherEnquiry === 'object' && teacherDoc.teacherEnquiry !== null
      ? Number(teacherDoc.teacherEnquiry.id)
      : Number(teacherDoc.teacherEnquiry || 0)

    // 1. Find all allocations for this teacher
    const allocRes = await p.find({
      collection: 'teacher-allocations',
      where: { teacher: { equals: teacherId } },
      limit: 2000,
      depth: 0,
      overrideAccess: true,
    })
    const allocIds = (allocRes.docs || []).map((a: any) => Number(a.id)).filter(Boolean)

    // 2. Delete dependent work, financial ledger, payouts, commissions, payments & feedback
    const orTeacherOrAlloc: Record<string, unknown>[] = [{ teacher: { equals: teacherId } }]
    if (allocIds.length > 0) orTeacherOrAlloc.push({ allocation: { in: allocIds } })

    const [workRes, txnsRes, payoutsRes, commsRes, feedbackRes] = await Promise.all([
      p.find({ collection: 'allocation-work', where: { or: orTeacherOrAlloc }, limit: 3000, depth: 0, overrideAccess: true }).catch(() => ({ docs: [] })),
      p.find({ collection: 'financial-transactions', where: { or: orTeacherOrAlloc }, limit: 3000, depth: 0, overrideAccess: true }).catch(() => ({ docs: [] })),
      p.find({ collection: 'teacher-payouts', where: { or: orTeacherOrAlloc }, limit: 3000, depth: 0, overrideAccess: true }).catch(() => ({ docs: [] })),
      p.find({ collection: 'monthly-commission-records', where: { or: orTeacherOrAlloc }, limit: 3000, depth: 0, overrideAccess: true }).catch(() => ({ docs: [] })),
      p.find({ collection: 'teacher-feedback', where: { teacher: { equals: teacherId } }, limit: 1000, depth: 0, overrideAccess: true }).catch(() => ({ docs: [] })),
    ])

    await deleteIds(p, 'allocation-work', (workRes.docs || []).map((d: any) => Number(d.id)))
    await deleteIds(p, 'financial-transactions', (txnsRes.docs || []).map((d: any) => Number(d.id)))
    await deleteIds(p, 'teacher-payouts', (payoutsRes.docs || []).map((d: any) => Number(d.id)))
    await deleteIds(p, 'monthly-commission-records', (commsRes.docs || []).map((d: any) => Number(d.id)))
    await deleteIds(p, 'teacher-feedback', (feedbackRes.docs || []).map((d: any) => Number(d.id)))

    const orPayments: Record<string, unknown>[] = [{ teacherProfile: { equals: teacherId } }]
    if (enqId > 0) orPayments.push({ teacherEnquiry: { equals: enqId } })
    if (allocIds.length > 0) orPayments.push({ allocation: { in: allocIds } })
    const paysRes = await p.find({ collection: 'payments', where: { or: orPayments }, limit: 3000, depth: 0, overrideAccess: true }).catch(() => ({ docs: [] }))
    await deleteIds(p, 'payments', (paysRes.docs || []).map((d: any) => Number(d.id)))

    // 3. Delete allocations, teacher profile, and linked enquiry
    await deleteIds(p, 'teacher-allocations', allocIds)
    await p.delete({ collection: 'teacher-profiles', id: teacherId, overrideAccess: true })
    if (enqId > 0) {
      await p.delete({ collection: 'teacher-enquiries', id: enqId, overrideAccess: true }).catch(() => undefined)
    }

    // 4. Delete teacher-owned user files and pure-teacher user account (never delete staff/admin accounts)
    if (userId > 0) {
      const filesRes = await p.find({ collection: 'user-files', where: { owner: { equals: userId } }, limit: 1000, depth: 0, overrideAccess: true }).catch(() => ({ docs: [] }))
      await deleteIds(p, 'user-files', (filesRes.docs || []).map((d: any) => Number(d.id)))

      const linkedUser = await p.findByID({ collection: 'users', id: userId, depth: 0, overrideAccess: true }).catch(() => null)
      if (linkedUser) {
        const rawRoles: string[] = Array.isArray(linkedUser.roles)
          ? linkedUser.roles
          : linkedUser.role
            ? [String(linkedUser.role)]
            : []
        const nonTeacherRoles = rawRoles.filter((r) => r !== 'teacher')
        if (nonTeacherRoles.length === 0) {
          await p.delete({ collection: 'users', id: userId, overrideAccess: true }).catch(() => undefined)
        } else {
          await p.update({
            collection: 'users',
            id: userId,
            data: { roles: nonTeacherRoles, role: nonTeacherRoles[0], teacherProfile: null },
            overrideAccess: true,
          }).catch(() => undefined)
        }
      }
    }

    return Response.json({
      deleted: true,
      teacherProfileId: teacherId,
      allocationsDeleted: allocIds.length,
    })
  } catch (err: unknown) {
    return Response.json(
      { error: err instanceof Error ? err.message : 'Failed to permanently delete teacher.' },
      { status: 500 },
    )
  }
}

