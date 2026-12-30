import { getPayload } from 'payload'
import config from '@/payload.config'
import { isStaffUser } from '@/lib/permissions'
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

/**
 * Admin endpoint to manually (or later via DigiLocker/automation) approve or reject a teacher's KYC documents.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    if (!user) return Response.json({ error: 'Authentication required.' }, { status: 401 })
    if (!isStaffUser(user)) {
      return Response.json({ error: 'Admin access required.' }, { status: 403 })
    }

    const { id } = await context.params
    const profileId = Number(id)
    if (!Number.isFinite(profileId) || profileId <= 0) {
      return Response.json({ error: 'Invalid teacher profile id.' }, { status: 400 })
    }

    const profile = await (payload as any).findByID({
      collection: 'teacher-profiles',
      id: profileId,
      depth: 0,
      overrideAccess: true,
    }).catch(() => null)

    if (!profile) {
      return Response.json({ error: 'Teacher profile not found.' }, { status: 404 })
    }

    const body = await request.json().catch(() => ({}))
    const action = body.action === 'approve' ? 'verified' : body.action === 'reject' ? 'rejected' : null
    if (!action) {
      return Response.json({ error: 'Action must be approve or reject.' }, { status: 400 })
    }

    const now = new Date().toISOString()
    const currentKyc = profile.kyc || {}
    const updated = await (payload as any).update({
      collection: 'teacher-profiles',
      id: profile.id,
      data: {
        kyc: {
          ...currentKyc,
          status: action,
          aadhaarStatus: action === 'verified' ? 'verified' : 'rejected',
          qualificationStatus: action === 'verified' ? 'verified' : 'rejected',
          reviewNotes: String(body.notes ?? '').trim() || undefined,
          reviewedAt: now,
        },
      },
      overrideAccess: true,
    })

    const teacherUserId = typeof profile.user === 'object' ? profile.user?.id : profile.user
    if (teacherUserId) {
      await notifyUsers(payload, [teacherUserId], {
        type: `teacher_kyc_${action}`,
        title: action === 'verified' ? 'KYC Verified ✓' : 'KYC Document Needs Re-upload',
        body: action === 'verified'
          ? 'Your Aadhaar & qualification documents are verified. You now have the Verified badge!'
          : String(body.notes ?? '').trim() || 'Please re-upload clear Aadhaar & qualification documents.',
        entityType: 'teacher-profiles',
        entityId: profile.id,
        screen: '/(teacher)',
        dedupeKey: `kyc-${profile.id}-${action}-${now.slice(0, 10)}`,
      })
    }

    return Response.json({
      message: action === 'verified' ? 'Teacher KYC approved.' : 'Teacher KYC rejected.',
      kyc: updated.kyc,
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to verify teacher KYC.'
    return Response.json({ error: message }, { status: 400 })
  }
}
