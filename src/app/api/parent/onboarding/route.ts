import { getPayload } from 'payload'
import config from '@/payload.config'
import { extractRoles } from '@/lib/auth'
import { phoneLookupKey } from '@/lib/phoneOtp'

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With',
  }
}

export async function OPTIONS(): Promise<Response> {
  return new Response(null, { status: 204, headers: corsHeaders() })
}

async function authenticateParentOrStudent(request: Request) {
  const payload = await getPayload({ config })
  const { user } = await payload.auth({ headers: request.headers })
  if (!user) {
    return { payload, user: null, error: Response.json({ error: 'Authentication required.' }, { status: 401 }) }
  }
  const roles = extractRoles((user as any).roles, (user as any).role)
  if (!roles.includes('student') && !roles.includes('super_admin')) {
    return { payload, user: null, error: Response.json({ error: 'Parent or student access required.' }, { status: 403 }) }
  }
  return { payload, user: user as any, error: null }
}

async function findOwnRequirement(payload: any, user: any) {
  const byUser = await payload.find({
    collection: 'student-enquiries',
    where: { parentUser: { equals: user.id } },
    sort: '-updatedAt',
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  if (byUser.docs.length > 0) return byUser.docs[0]

  const phone = String(user.phone ?? '').trim()
  if (phone) {
    const tail10 = phoneLookupKey(phone)
    const byPhone = await payload.find({
      collection: 'student-enquiries',
      where: {
        or: [
          { phoneNumber: { equals: phone } },
          ...(tail10.length === 10 ? [{ phoneNumber: { like: tail10 } }] : []),
        ],
      },
      sort: '-updatedAt',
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
    const { payload, user, error } = await authenticateParentOrStudent(request)
    if (error || !user) return error!
    const requirement = await findOwnRequirement(payload, user)
    return Response.json({ requirement })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load onboarding requirement.'
    return Response.json({ error: message }, { status: 500 })
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const { payload, user, error } = await authenticateParentOrStudent(request)
    if (error || !user) return error!

    const body = await request.json().catch(() => ({}))
    const studentClass = String(body.studentClass ?? '').trim()
    const subjectsList: string[] = Array.isArray(body.subjects)
      ? body.subjects.map((s: unknown) => String(s).trim()).filter(Boolean)
      : String(body.subjects ?? '').split(',').map(s => s.trim()).filter(Boolean)

    const locality = String(body.locality ?? '').trim()
    const budgetRange = String(body.budgetRange ?? '').trim()
    const name = String(body.name ?? user.fullName ?? '').trim()
    const phoneNumber = String(body.phoneNumber ?? user.phone ?? '').trim()

    if (!studentClass || subjectsList.length === 0 || !locality || !budgetRange || !name) {
      return Response.json(
        { error: 'Please complete class, subjects, location, budget, and name.' },
        { status: 400 },
      )
    }
    if (!phoneNumber) {
      return Response.json(
        { error: 'Please enter your mobile number in Preferences.' },
        { status: 400 },
      )
    }

    const latitude = typeof body.latitude === 'number' && Number.isFinite(body.latitude) ? body.latitude : null
    const longitude = typeof body.longitude === 'number' && Number.isFinite(body.longitude) ? body.longitude : null

    const data: Record<string, unknown> = {
      name,
      phoneNumber,
      studentClass,
      board: String(body.board ?? '').trim() || undefined,
      lookingFor: body.lookingFor === 'self' ? 'self' : 'child',
      subjects: subjectsList.map(subject => ({ subject })),
      preferredTiming: String(body.preferredTiming ?? 'Flexible').trim(),
      locality,
      latitude,
      longitude,
      locationAddress: String(body.locationAddress ?? '').trim() || undefined,
      budgetRange,
      studentGender: body.studentGender === 'male' || body.studentGender === 'female' || body.studentGender === 'other'
        ? body.studentGender
        : undefined,
      preferredTeacherGender: body.preferredTeacherGender === 'male' || body.preferredTeacherGender === 'female'
        ? body.preferredTeacherGender
        : 'any',
      additionalNotes: String(body.additionalNotes ?? '').trim() || undefined,
      agreedToPolicy: true,
      parentUser: user.id,
    }

    const existing = await findOwnRequirement(payload, user)
    const requirement = existing
      ? await (payload as any).update({
          collection: 'student-enquiries',
          id: existing.id,
          data,
          overrideAccess: true,
        })
      : await (payload as any).create({
          collection: 'student-enquiries',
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

    return Response.json({ message: 'Requirement saved.', requirement })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to save onboarding requirement.'
    return Response.json({ error: message }, { status: 400 })
  }
}
