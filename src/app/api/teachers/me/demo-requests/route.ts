import { getPayload } from 'payload'
import config from '@/payload.config'
import { extractRoles } from '@/lib/auth'
import { findTeacherProfileForUser } from '@/services/teacherPlanService'
import { checkDemoRequestRateLimit, formatDemoRequestForTeacher } from '@/services/demoRequestService'
import { notifyUsers } from '@/services/notificationService'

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

export async function GET(request: Request): Promise<Response> {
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
      return Response.json({ requests: [] })
    }

    const res = await (payload as any).find({
      collection: 'demo-requests',
      where: { teacher: { equals: profile.id } },
      sort: '-createdAt',
      limit: 50,
      depth: 1,
      overrideAccess: true,
    })

    return Response.json({
      requests: res.docs.map((doc: any) => formatDemoRequestForTeacher(doc, profile)),
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load demo requests.'
    return Response.json({ error: message }, { status: 500 })
  }
}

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
      return Response.json({ error: 'Complete your teacher profile first.' }, { status: 404 })
    }

    const body = await request.json().catch(() => ({}))
    const requirementId = Number(body.requirementId)
    if (!Number.isFinite(requirementId) || requirementId <= 0) {
      return Response.json({ error: 'Valid requirementId is required.' }, { status: 400 })
    }

    const reqDoc = await (payload as any).findByID({
      collection: 'student-enquiries',
      id: requirementId,
      depth: 0,
      overrideAccess: true,
    }).catch(() => null)

    if (!reqDoc) {
      return Response.json({ error: 'Student requirement not found.' }, { status: 404 })
    }
    if (reqDoc.enquiryStatus === 'closed' || reqDoc.enquiryStatus === 'allocated' || reqDoc.status === 'closed' || reqDoc.status === 'rejected') {
      return Response.json({ error: 'This student requirement is no longer open.' }, { status: 409 })
    }

    const parentUserId = typeof reqDoc.parentUser === 'object' ? reqDoc.parentUser?.id : reqDoc.parentUser
    if (!parentUserId) {
      return Response.json({ error: 'This parent has not linked an app account yet.' }, { status: 400 })
    }

    const existing = await (payload as any).find({
      collection: 'demo-requests',
      where: {
        and: [
          { teacher: { equals: profile.id } },
          { requirement: { equals: reqDoc.id } },
          { status: { in: ['pending', 'accepted'] } },
        ],
      },
      limit: 1,
      depth: 1,
      overrideAccess: true,
    })

    if (existing.docs.length > 0) {
      return Response.json({
        message: 'A request already exists for this student requirement.',
        request: formatDemoRequestForTeacher(existing.docs[0], profile),
      })
    }

    const rateCheck = await checkDemoRequestRateLimit(payload, {
      senderRole: 'teacher',
      teacherId: profile.id,
      parentUserId: Number(parentUserId),
    })
    if (!rateCheck.ok) {
      return Response.json(
        { error: rateCheck.error, code: rateCheck.code },
        { status: rateCheck.status, headers: { 'Retry-After': String(rateCheck.retryAfterSeconds) } },
      )
    }

    const teacherUserId = typeof profile.user === 'object' ? profile.user?.id : profile.user ?? user.id
    const created = await (payload as any).create({
      collection: 'demo-requests',
      data: {
        parentUser: parentUserId,
        requirement: reqDoc.id,
        teacher: profile.id,
        teacherUser: teacherUserId,
        initiatedBy: 'teacher',
        status: 'pending',
        preferredSlot: String(body.preferredSlot ?? reqDoc.preferredTiming ?? 'Flexible').trim(),
        teacherNote: String(body.teacherNote ?? '').trim() || undefined,
      },
      depth: 1,
      overrideAccess: true,
    })

    const teacherName = profile.name || 'A nearby teacher'
    const classLabel = reqDoc.studentClass ? ` for ${reqDoc.studentClass}` : ''
    await notifyUsers(payload, [parentUserId], {
      type: 'teacher_demo_request_created',
      title: 'New Teacher Request',
      body: `${teacherName} wants to teach${classLabel}. Tap to review & accept.`,
      entityType: 'demo-requests',
      entityId: created.id,
      screen: '/parent/requests',
      dedupeKey: `teacher-req-${created.id}`,
    })

    return Response.json({
      message: 'Teaching request sent! Parent details unlock once accepted.',
      request: formatDemoRequestForTeacher(created, profile),
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to send teaching request.'
    return Response.json({ error: message }, { status: 400 })
  }
}
