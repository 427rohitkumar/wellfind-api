import { getPayload } from 'payload'
import config from '@/payload.config'
import { extractRoles } from '@/lib/auth'
import { findTeacherProfileForUser } from '@/services/teacherPlanService'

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

const MAX_BYTES = 5 * 1024 * 1024

export async function POST(request: Request): Promise<Response> {
  try {
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    if (!user) return Response.json({ error: 'Authentication required.' }, { status: 401 })

    const roles = extractRoles((user as any).roles, (user as any).role)
    if (!roles.includes('teacher') && !roles.includes('super_admin')) {
      return Response.json({ error: 'Teacher access required.' }, { status: 403 })
    }

    const profile = await findTeacherProfileForUser(payload, user)
    if (!profile) {
      return Response.json({ error: 'Complete teacher onboarding first.' }, { status: 404 })
    }

    const formData = await request.formData()
    const field = String(formData.get('field') ?? '').trim()
    const file = formData.get('file')
    if (field !== 'aadhaarDocument' && field !== 'qualificationDocument') {
      return Response.json({ error: 'field must be aadhaarDocument or qualificationDocument.' }, { status: 400 })
    }
    if (!file || !(file instanceof File)) {
      return Response.json({ error: 'Document file is required.' }, { status: 400 })
    }
    if (file.size > MAX_BYTES) {
      return Response.json({ error: 'File size must be under 5 MB.' }, { status: 400 })
    }

    const arrayBuffer = await file.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)
    const docType = field === 'aadhaarDocument' ? 'aadhaar' : 'qualification'

    const docLabel = docType === 'aadhaar' ? 'Aadhaar Card' : 'Qualification Certificate'
    const safeOwnerName = String(profile.name ?? user.email ?? `teacher-${profile.id}`).trim().slice(0, 120)
    const altText = `${docLabel} - ${safeOwnerName}`.slice(0, 200)

    const uploaded = await (payload as any).create({
      collection: 'teacher-documents',
      data: {
        owner: user.id,
        alt: altText,
        verificationStatus: 'pending',
      },
      file: {
        data: buffer,
        mimetype: file.type || 'image/jpeg',
        name: file.name || `${docType}-${profile.id}.jpg`,
        size: file.size,
      },
      overrideAccess: true,
    })

    const currentKyc = profile.kyc || {}
    const nextAadhaarStatus = field === 'aadhaarDocument' ? 'uploaded' : (currentKyc.aadhaarStatus || 'not_uploaded')
    const nextQualStatus = field === 'qualificationDocument' ? 'uploaded' : (currentKyc.qualificationStatus || 'not_uploaded')
    const bothUploaded = nextAadhaarStatus === 'uploaded' && nextQualStatus === 'uploaded'
    const nextStatus = currentKyc.status === 'verified'
      ? 'verified'
      : bothUploaded
        ? 'pending_review'
        : 'not_submitted'

    const updated = await (payload as any).update({
      collection: 'teacher-profiles',
      id: profile.id,
      data: {
        kyc: {
          ...currentKyc,
          status: nextStatus,
          aadhaarStatus: nextAadhaarStatus,
          qualificationStatus: nextQualStatus,
          ...(field === 'aadhaarDocument' ? { aadhaarDocument: uploaded.id } : { qualificationDocument: uploaded.id }),
        },
      },
      overrideAccess: true,
    })

    return Response.json({
      message: `${docType === 'aadhaar' ? 'Aadhaar Card' : 'Qualification certificate'} uploaded!`,
      kyc: updated.kyc,
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to upload KYC document.'
    return Response.json({ error: message }, { status: 400 })
  }
}
