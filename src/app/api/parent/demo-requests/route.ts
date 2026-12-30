import { getPayload } from 'payload'
import config from '@/payload.config'
import { extractRoles } from '@/lib/auth'
import { checkDemoRequestRateLimit, computeTeacherFeeBreakdown } from '@/services/demoRequestService'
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

async function authenticateParent(request: Request) {
  const payload = await getPayload({ config })
  const { user } = await payload.auth({ headers: request.headers })
  if (!user) return { payload, user: null, error: Response.json({ error: 'Authentication required.' }, { status: 401 }) }
  const roles = extractRoles((user as any).roles, (user as any).role)
  if (!roles.includes('student') && !roles.includes('super_admin')) {
    return { payload, user: null, error: Response.json({ error: 'Parent or student access required.' }, { status: 403 }) }
  }
  return { payload, user: user as any, error: null }
}

export async function GET(request: Request): Promise<Response> {
  try {
    const { payload, user, error } = await authenticateParent(request)
    if (error || !user) return error!

    const res = await (payload as any).find({
      collection: 'demo-requests',
      where: { parentUser: { equals: user.id } },
      sort: '-createdAt',
      limit: 50,
      depth: 1,
      overrideAccess: true,
    })

    const requests = res.docs.map((doc: any) => {
      const t = typeof doc.teacher === 'object' && doc.teacher ? doc.teacher : null
      const tUser = t && typeof t.user === 'object' && t.user ? t.user : null
      const tAvatar = t?.profilePhotoUrl || t?.avatarUrl || tUser?.avatar || null
      const reqObj = typeof doc.requirement === 'object' && doc.requirement ? doc.requirement : null
      const feeBreakdown = computeTeacherFeeBreakdown(t, reqObj)
      const explicitMode = doc.trackingMode === 'smart' || doc.trackingMode === 'basic'
        ? (doc.trackingMode as 'basic' | 'smart')
        : null
      const trackingMode: 'basic' | 'smart' = explicitMode
        ?? ((Boolean(doc.smartTrackingEnabled) || doc.smartTrackingStatus === 'active') ? 'smart' : 'basic')
      return {
        id: doc.id,
        initiatedBy: doc.initiatedBy === 'teacher' ? 'teacher' : 'parent',
        status: doc.status,
        bookingStatus: doc.bookingStatus || 'none',
        parentBookedAt: doc.parentBookedAt || null,
        confirmedAt: doc.confirmedAt || null,
        classStartedAt: doc.classStartedAt || null,
        agreedMonthlyFee: doc.agreedMonthlyFee ?? null,
        parentFeeConfirmed: Boolean(doc.parentFeeConfirmed),
        parentFeeConfirmedAt: doc.parentFeeConfirmedAt || null,
        trackingMode,
        smartTrackingEnabled: trackingMode === 'smart' && Boolean(doc.smartTrackingEnabled) && doc.smartTrackingStatus !== 'paused',
        smartTrackingRequestedBy: (doc.smartTrackingRequestedBy || 'none') as 'none' | 'teacher' | 'parent',
        baseMonthlyFee: typeof doc.baseMonthlyFee === 'number' && doc.baseMonthlyFee > 0 ? doc.baseMonthlyFee : feeBreakdown.baseMonthlyFee,
        saasAddonFee: feeBreakdown.saasAddonFee,
        suggestedMonthlyFee: feeBreakdown.suggestedMonthlyFee,
        preferredSlot: doc.preferredSlot,
        teacherNote: doc.teacherNote || '',
        teacher: t
          ? {
              id: t.id,
              name: t.name,
              gender: t.gender || null,
              avatar: typeof tAvatar === 'string' && tAvatar.trim() ? tAvatar.trim() : null,
              locality: t.locality || null,
              primarySubject: t.primarySubject || null,
              expectedMonthlyFee: t.expectedMonthlyFee || null,
              classLevels: t.classLevels || null,
              boards: t.boards || null,
              qualification: t.qualification || null,
              experienceYears: t.experienceYears || null,
              teachingSchedule: t.teachingSchedule || null,
              teachingHighlight: t.teachingHighlight || null,
              sampleVideoUrl: t.sampleVideoUrl || null,
              ratingAvg: typeof t.ratingAvg === 'number' ? t.ratingAvg : 0,
              reviewCount: typeof t.reviewCount === 'number' ? t.reviewCount : 0,
              attendancePercent: typeof t.attendancePercent === 'number' ? t.attendancePercent : 100,
              qualificationVerified: Boolean(t.qualificationVerified),
              saasOptIn: Boolean(t.saasOptIn),
              ...(doc.status === 'accepted' && t.mobile ? { mobile: t.mobile } : {}),
            }
          : doc.teacher,
        createdAt: doc.createdAt,
      }
    })

    return Response.json({ requests })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load demo requests.'
    return Response.json({ error: message }, { status: 500 })
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const { payload, user, error } = await authenticateParent(request)
    if (error || !user) return error!

    const body = await request.json().catch(() => ({}))
    const teacherId = Number(body.teacherId)
    if (!Number.isFinite(teacherId) || teacherId <= 0) {
      return Response.json({ error: 'Valid teacherId is required.' }, { status: 400 })
    }

    const teacher = await (payload as any).findByID({
      collection: 'teacher-profiles',
      id: teacherId,
      depth: 0,
      overrideAccess: true,
    }).catch(() => null)

    if (!teacher || !teacher.isLiveOnMap) {
      return Response.json({ error: 'Selected teacher is not available for demo requests.' }, { status: 404 })
    }

    const existing = await (payload as any).find({
      collection: 'demo-requests',
      where: {
        and: [
          { parentUser: { equals: user.id } },
          { teacher: { equals: teacher.id } },
          { status: { in: ['pending', 'accepted'] } },
        ],
      },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })

    if (existing.docs.length > 0) {
      return Response.json({
        message: 'Demo request already exists for this teacher.',
        request: existing.docs[0],
      })
    }

    const rateCheck = await checkDemoRequestRateLimit(payload, {
      senderRole: 'parent',
      teacherId: teacher.id,
      parentUserId: user.id,
    })
    if (!rateCheck.ok) {
      return Response.json(
        { error: rateCheck.error, code: rateCheck.code },
        { status: rateCheck.status, headers: { 'Retry-After': String(rateCheck.retryAfterSeconds) } },
      )
    }

    const reqRes = await (payload as any).find({
      collection: 'student-enquiries',
      where: { parentUser: { equals: user.id } },
      sort: '-updatedAt',
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })

    const teacherUserId = typeof teacher.user === 'object' ? teacher.user?.id : teacher.user ?? undefined
    const reqDoc = reqRes.docs[0] ?? null
    const trackingMode: 'basic' | 'smart' = body.trackingMode === 'smart' ? 'smart' : 'basic'
    const feeBreakdown = computeTeacherFeeBreakdown(teacher, reqDoc)
    const addonFee = Number(teacher.saasAddonFee) > 0 ? Math.round(Number(teacher.saasAddonFee)) : 200
    const baseFee = feeBreakdown.baseMonthlyFee ?? null
    const agreedFee = baseFee !== null ? (trackingMode === 'smart' ? baseFee + addonFee : baseFee) : null

    const created = await (payload as any).create({
      collection: 'demo-requests',
      data: {
        parentUser: user.id,
        requirement: reqDoc?.id ?? undefined,
        teacher: teacher.id,
        teacherUser: teacherUserId,
        initiatedBy: 'parent',
        status: 'pending',
        trackingMode,
        smartTrackingFee: addonFee,
        ...(baseFee !== null ? { baseMonthlyFee: baseFee } : {}),
        ...(agreedFee !== null ? { agreedMonthlyFee: agreedFee } : {}),
        preferredSlot: String(body.preferredSlot ?? reqDoc?.preferredTiming ?? 'Flexible').trim(),
        parentNote: String(body.parentNote ?? '').trim() || undefined,
      },
      overrideAccess: true,
    })

    if (teacherUserId) {
      const requesterName = reqDoc?.name || user.fullName || 'A parent'
      const classLabel = reqDoc?.studentClass ? ` (${reqDoc.studentClass})` : ''
      await notifyUsers(payload, [teacherUserId], {
        type: 'demo_request_created',
        title: 'New Demo Request',
        body: `${requesterName}${classLabel} requested a free demo in ${reqDoc?.locality || 'your area'}.`,
        entityType: 'demo-requests',
        entityId: created.id,
        screen: `/teacher-request/${created.id}`,
        dedupeKey: `demo-req-${created.id}`,
      })
    }

    return Response.json({ message: 'Demo request sent to teacher!', request: created })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to create demo request.'
    return Response.json({ error: message }, { status: 400 })
  }
}
