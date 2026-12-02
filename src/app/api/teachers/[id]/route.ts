import { getPayload } from 'payload'
import config from '@/payload.config'
import {  } from '@/lib/auth'
import { canAccessRequest } from '@/lib/permissions'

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

    return Response.json(doc)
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

/**
 * DELETE /api/teachers/:id
 * Delete a teacher profile. super_admin only.
 */
export async function DELETE(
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

    const deleted = await payload.delete({
      collection: 'teacher-profiles',
      id,
    })

    return Response.json(deleted)
  } catch (err: unknown) {
    return Response.json(
      { error: err instanceof Error ? err.message : 'Failed to delete teacher profile.' },
      { status: 500 },
    )
  }
}

