import { getPayload } from 'payload'
import config from '@/payload.config'
import { extractRoles } from '@/lib/auth'
import { normalizeTeachingMode } from '@/lib/onlineClass'
import { phoneLookupKey } from '@/lib/phoneOtp'

export async function OPTIONS(): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With',
    },
  })
}

async function authenticateTeacher(request: Request) {
  const payload = await getPayload({ config })
  const { user } = await payload.auth({ headers: request.headers })
  if (!user) {
    return { payload, user: null, error: Response.json({ error: 'Authentication required.' }, { status: 401 }) }
  }
  const roles = extractRoles((user as any).roles, (user as any).role)
  if (!roles.includes('teacher') && !roles.includes('super_admin')) {
    return { payload, user: null, error: Response.json({ error: 'Teacher access required.' }, { status: 403 }) }
  }
  return { payload, user: user as any, error: null }
}

async function findOwnTeacherProfile(payload: any, user: any) {
  const byUser = await payload.find({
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
    const byPhone = await payload.find({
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

export async function GET(request: Request): Promise<Response> {
  try {
    const { payload, user, error } = await authenticateTeacher(request)
    if (error || !user) return error!
    const profile = await findOwnTeacherProfile(payload, user)
    return Response.json({ profile })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load teacher onboarding.'
    return Response.json({ error: message }, { status: 500 })
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const { payload, user, error } = await authenticateTeacher(request)
    if (error || !user) return error!

    const body = await request.json().catch(() => ({}))
    const name = String(body.name ?? user.fullName ?? '').trim()
    const mobile = String(body.mobile ?? user.phone ?? '').trim()
    const email = String(body.email ?? user.email ?? '').trim()
    const qualification = String(body.qualification ?? '').trim()
    const primarySubject = String(body.primarySubject ?? '').trim()
    const classLevels = String(body.classLevels ?? '').trim()
    const locality = String(body.locality ?? '').trim()

    if (!name || !mobile || !qualification || !primarySubject || !classLevels || !locality) {
      return Response.json(
        { error: 'Please complete your personal info, qualification, subjects/classes, and location.' },
        { status: 400 },
      )
    }

    const latitude = typeof body.latitude === 'number' && Number.isFinite(body.latitude) ? body.latitude : null
    const longitude = typeof body.longitude === 'number' && Number.isFinite(body.longitude) ? body.longitude : null
    const serviceRadiusKm = typeof body.serviceRadiusKm === 'number' && Number.isFinite(body.serviceRadiusKm)
      ? Math.max(1, Math.min(50, body.serviceRadiusKm))
      : 5

    const planType = body.planType === '1_year' ? '1_year' : body.planType === '6_months' ? '6_months' : undefined
    const allowedSchedules = new Set(['mon_fri', 'mon_sat', 'mon_sun', 'alternate'])
    const teachingSchedule = allowedSchedules.has(String(body.teachingSchedule ?? ''))
      ? String(body.teachingSchedule)
      : 'mon_sat'
    const teachingMode = normalizeTeachingMode(body.teachingMode)

    const classFeeMatrix = Array.isArray(body.classFeeMatrix)
      ? body.classFeeMatrix
          .map((row: any) => ({
            studentClass: String(row?.studentClass ?? '').trim(),
            board: String(row?.board ?? '').trim(),
            monthlyFee: Number(row?.monthlyFee),
          }))
          .filter((row: any) => row.studentClass && row.board && Number.isFinite(row.monthlyFee) && row.monthlyFee > 0)
      : undefined

    const saasOptIn = Boolean(body.saasOptIn)
    const rawAddon = Number(body.saasAddonFee)
    const saasAddonFee = saasOptIn ? (Number.isFinite(rawAddon) && rawAddon > 0 ? rawAddon : 200) : 0
    const rawVideo = String(body.sampleVideoUrl ?? '').trim()
    const sampleVideoUrl = /^https?:\/\/.+/i.test(rawVideo) ? rawVideo : undefined
    const teachingHighlight = String(body.teachingHighlight ?? '').trim() || undefined

    const data: Record<string, unknown> = {
      name,
      email,
      mobile,
      gender: body.gender === 'male' || body.gender === 'female' || body.gender === 'other' ? body.gender : undefined,
      qualification,
      experienceYears: String(body.experienceYears ?? '').trim() || undefined,
      primarySubject,
      classLevels,
      boards: String(body.boards ?? '').trim() || undefined,
      availability: String(body.availability ?? 'Flexible').trim(),
      expectedMonthlyFee: String(body.expectedMonthlyFee ?? '').trim() || undefined,
      teachingSchedule,
      teachingMode,
      ...(classFeeMatrix !== undefined ? { classFeeMatrix } : {}),
      saasOptIn,
      saasAddonFee,
      ...(sampleVideoUrl !== undefined ? { sampleVideoUrl } : {}),
      ...(teachingHighlight !== undefined ? { teachingHighlight } : {}),
      locality,
      latitude,
      longitude,
      locationAddress: String(body.locationAddress ?? '').trim() || undefined,
      serviceRadiusKm,
      applicantNotes: String(body.applicantNotes ?? '').trim() || undefined,
      planType,
      user: user.id,
    }

    const existing = await findOwnTeacherProfile(payload, user)
    const profile = existing
      ? await (payload as any).update({
          collection: 'teacher-profiles',
          id: existing.id,
          data,
          overrideAccess: true,
        })
      : await (payload as any).create({
          collection: 'teacher-profiles',
          data,
          overrideAccess: true,
        })

    if (name && name !== user.fullName) {
      await (payload as any).update({
        collection: 'users',
        id: user.id,
        data: { fullName: name },
        context: { skipAccountMail: true },
        overrideAccess: true,
      }).catch(() => undefined)
    }

    return Response.json({ message: 'Teacher onboarding saved.', profile })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to save teacher onboarding.'
    return Response.json({ error: message }, { status: 400 })
  }
}
