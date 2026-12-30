import { findMatchedMonthlyFee, haversineKm } from '@/services/teacherMapService'

function parseFallbackFee(raw: unknown): number | null {
  const nums = String(raw ?? '').replace(/,/g, '').match(/\d+/g)?.map(Number).filter(n => Number.isFinite(n) && n > 0) ?? []
  return nums.length > 0 ? nums[0] : null
}

export function computeTeacherFeeBreakdown(teacherProfile: any, req: any): {
  baseMonthlyFee: number | null
  saasAddonFee: number
  suggestedMonthlyFee: number | null
} {
  const matched = findMatchedMonthlyFee(teacherProfile, req)
  const baseMonthlyFee = matched ?? parseFallbackFee(teacherProfile?.expectedMonthlyFee)
  const saasOptIn = Boolean(teacherProfile?.saasOptIn)
  const saasAddonFee = saasOptIn
    ? (Number(teacherProfile?.saasAddonFee) > 0 ? Number(teacherProfile.saasAddonFee) : 200)
    : 0
  const suggestedMonthlyFee = baseMonthlyFee !== null ? Math.round(baseMonthlyFee + saasAddonFee) : null
  return { baseMonthlyFee, saasAddonFee, suggestedMonthlyFee }
}

function extractSubjects(raw: unknown): string {
  if (!Array.isArray(raw)) return ''
  return raw
    .map((item) => (typeof item === 'string' ? item : (item as { subject?: string } | null)?.subject || ''))
    .filter(Boolean)
    .join(', ')
}

export function formatDemoRequestForTeacher(doc: any, teacherProfile: any) {
  const req = typeof doc.requirement === 'object' && doc.requirement ? doc.requirement : null
  const parent = typeof doc.parentUser === 'object' && doc.parentUser ? doc.parentUser : null
  const isAccepted = doc.status === 'accepted'

  let distanceKm: number | null = null
  if (
    typeof teacherProfile?.latitude === 'number'
    && typeof teacherProfile?.longitude === 'number'
    && typeof req?.latitude === 'number'
    && typeof req?.longitude === 'number'
  ) {
    distanceKm = Math.round(haversineKm(teacherProfile.latitude, teacherProfile.longitude, req.latitude, req.longitude) * 10) / 10
  }

  const contactPhone = isAccepted ? (req?.phoneNumber || parent?.phone || '') : undefined

  const teacherCoords =
    typeof teacherProfile?.latitude === 'number' && typeof teacherProfile?.longitude === 'number'
      ? { latitude: teacherProfile.latitude, longitude: teacherProfile.longitude }
      : null
  const requirementCoords =
    typeof req?.latitude === 'number' && typeof req?.longitude === 'number'
      ? { latitude: req.latitude, longitude: req.longitude }
      : null

  const requesterType = req?.lookingFor === 'self' ? 'Student' : 'Parent'
  const initiatedBy: 'parent' | 'teacher' = doc.initiatedBy === 'teacher' ? 'teacher' : 'parent'
  const maskedName = req?.studentClass ? `${requesterType} • ${req.studentClass}` : `${requesterType} Requirement`
  const visibleParentName = isAccepted ? (parent?.fullName || parent?.name || requesterType) : maskedName
  const visibleReqName = isAccepted ? (req?.name || parent?.fullName || parent?.name || requesterType) : maskedName

  const feeBreakdown = computeTeacherFeeBreakdown(teacherProfile, req)
  const explicitMode = doc.trackingMode === 'smart' || doc.trackingMode === 'basic'
    ? (doc.trackingMode as 'basic' | 'smart')
    : null
  const trackingMode: 'basic' | 'smart' = explicitMode
    ?? ((Boolean(doc.smartTrackingEnabled) || doc.smartTrackingStatus === 'active') ? 'smart' : 'basic')
  const isSmartActive = trackingMode === 'smart' && doc.smartTrackingStatus !== 'paused'

  return {
    id: doc.id,
    initiatedBy,
    status: doc.status,
    bookingStatus: doc.bookingStatus || 'none',
    parentBookedAt: doc.parentBookedAt || null,
    confirmedAt: doc.confirmedAt || null,
    classStartedAt: doc.classStartedAt || null,
    agreedMonthlyFee: doc.agreedMonthlyFee ?? null,
    parentFeeConfirmed: Boolean(doc.parentFeeConfirmed),
    parentFeeConfirmedAt: doc.parentFeeConfirmedAt || null,
    trackingMode,
    teacherOffersSmartTracking: doc.teacherOffersSmartTracking !== false,
    smartTrackingEnabled: isSmartActive,
    smartTrackingStatus: (isSmartActive ? (doc.smartTrackingStatus || 'active') : (doc.smartTrackingStatus === 'paused' ? 'paused' : 'inactive')) as 'inactive' | 'active' | 'paused',
    smartTrackingRequestedBy: (doc.smartTrackingRequestedBy || 'none') as 'none' | 'teacher' | 'parent',
    baseMonthlyFee: typeof doc.baseMonthlyFee === 'number' && doc.baseMonthlyFee > 0 ? doc.baseMonthlyFee : feeBreakdown.baseMonthlyFee,
    saasAddonFee: Number(doc.smartTrackingFee) > 0 ? Number(doc.smartTrackingFee) : feeBreakdown.saasAddonFee,
    suggestedMonthlyFee: feeBreakdown.suggestedMonthlyFee,
    preferredSlot: doc.preferredSlot || req?.preferredTiming || 'Flexible',
    distanceKm,
    teacherCoords,
    requirementCoords,
    requesterType,
    accountCreatedAt: parent?.createdAt || req?.createdAt || doc.createdAt,
    subjects: extractSubjects(req?.subjects),
    notes: doc.parentNote || req?.additionalNotes || '',
    teacherNote: doc.teacherNote || '',
    parentUser: parent
      ? {
          id: parent.id,
          name: visibleParentName,
          createdAt: parent.createdAt,
          ...(contactPhone ? { phone: contactPhone } : {}),
        }
      : null,
    requirement: req
      ? {
          id: req.id,
          name: visibleReqName,
          studentClass: req.studentClass || '',
          board: req.board || '',
          locality: req.locality || '',
          budgetRange: req.budgetRange || '',
          ...(contactPhone ? { phoneNumber: contactPhone } : {}),
        }
      : null,
    createdAt: doc.createdAt,
  }
}

export const DAILY_DEMO_REQUEST_LIMIT = 5
export const DAILY_INCOMING_PARENT_LIMIT = 5
export const REREQUEST_COOLDOWN_MS = 48 * 60 * 60 * 1000

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000

function getIstStartOfTodayIso(nowMs = Date.now()): string {
  const istNow = new Date(nowMs + IST_OFFSET_MS)
  const istMidnightUtcMs =
    Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate()) - IST_OFFSET_MS
  return new Date(istMidnightUtcMs).toISOString()
}

function formatRemainingWait(ms: number): string {
  const totalMin = Math.max(1, Math.ceil(ms / 60_000))
  const hours = Math.floor(totalMin / 60)
  const mins = totalMin % 60
  if (hours <= 0) return `${mins}m`
  if (mins === 0) return `${hours}h`
  return `${hours}h ${mins}m`
}

export type RateLimitCheckResult =
  | { ok: true; remainingToday: number }
  | {
      ok: false
      status: 429
      code: 'COOLDOWN_48H' | 'DAILY_LIMIT' | 'PARENT_INBOX_FULL'
      error: string
      retryAfterSeconds: number
    }

/**
 * Enforces demo-request rate limits server-side:
 * 1) 48-hour cooldown before re-requesting the same teacher/student pair (including after cancel/decline).
 * 2) Maximum 5 outgoing requests per IST calendar day per sender (teacher or parent/student).
 * 3) Maximum 5 total incoming teacher requests per IST calendar day per parent/student (across all teachers).
 */
export async function checkDemoRequestRateLimit(
  payload: any,
  input: {
    senderRole: 'teacher' | 'parent'
    teacherId: number
    parentUserId: number
  },
): Promise<RateLimitCheckResult> {
  const nowMs = Date.now()
  const targetLabel = input.senderRole === 'teacher' ? 'student/parent' : 'teacher'

  // 1) Check 48-hour cooldown for this exact pair (most recent closed/declined/cancelled request)
  const lastPairRes = await payload.find({
    collection: 'demo-requests',
    where: {
      and: [
        { teacher: { equals: input.teacherId } },
        { parentUser: { equals: input.parentUserId } },
        { status: { in: ['declined', 'cancelled'] } },
      ],
    },
    sort: '-updatedAt',
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })

  const lastPair = lastPairRes?.docs?.[0]
  if (lastPair) {
    const refIso = lastPair.updatedAt || lastPair.createdAt
    const refMs = refIso ? new Date(refIso).getTime() : 0
    const elapsed = nowMs - refMs
    if (refMs > 0 && elapsed < REREQUEST_COOLDOWN_MS) {
      const remainingMs = REREQUEST_COOLDOWN_MS - elapsed
      return {
        ok: false,
        status: 429,
        code: 'COOLDOWN_48H',
        error: `Please wait ${formatRemainingWait(remainingMs)} before sending another request to this ${targetLabel} (48-hour cooldown).`,
        retryAfterSeconds: Math.ceil(remainingMs / 1000),
      }
    }
  }

  // 2) Check daily outgoing limit (5 requests per IST day)
  const todayStartIso = getIstStartOfTodayIso(nowMs)
  const senderWhere = input.senderRole === 'teacher'
    ? [
        { teacher: { equals: input.teacherId } },
        { initiatedBy: { equals: 'teacher' } },
      ]
    : [
        { parentUser: { equals: input.parentUserId } },
        { initiatedBy: { not_equals: 'teacher' } },
      ]

  const todayCountRes = await payload.count({
    collection: 'demo-requests',
    where: {
      and: [
        ...senderWhere,
        { createdAt: { greater_than_equal: todayStartIso } },
      ],
    },
    overrideAccess: true,
  })

  const sentToday = Number(todayCountRes?.totalDocs ?? 0)
  if (sentToday >= DAILY_DEMO_REQUEST_LIMIT) {
    const nextMidnightMs = new Date(todayStartIso).getTime() + 24 * 60 * 60 * 1000
    const retryAfterSeconds = Math.max(60, Math.ceil((nextMidnightMs - nowMs) / 1000))
    return {
      ok: false,
      status: 429,
      code: 'DAILY_LIMIT',
      error: `Daily limit reached: You can send up to ${DAILY_DEMO_REQUEST_LIMIT} requests per day. Please try again tomorrow.`,
      retryAfterSeconds,
    }
  }

  // 3) Check parent/student inbound daily cap (max 5 total teacher requests per IST day across ALL teachers)
  if (input.senderRole === 'teacher') {
    const receivedCountRes = await payload.count({
      collection: 'demo-requests',
      where: {
        and: [
          { parentUser: { equals: input.parentUserId } },
          { initiatedBy: { equals: 'teacher' } },
          { createdAt: { greater_than_equal: todayStartIso } },
        ],
      },
      overrideAccess: true,
    })
    const receivedToday = Number(receivedCountRes?.totalDocs ?? 0)
    if (receivedToday >= DAILY_INCOMING_PARENT_LIMIT) {
      const nextMidnightMs = new Date(todayStartIso).getTime() + 24 * 60 * 60 * 1000
      const retryAfterSeconds = Math.max(60, Math.ceil((nextMidnightMs - nowMs) / 1000))
      return {
        ok: false,
        status: 429,
        code: 'PARENT_INBOX_FULL',
        error: `This parent/student's daily request limit is full (${DAILY_INCOMING_PARENT_LIMIT}/${DAILY_INCOMING_PARENT_LIMIT} received today). Please try again tomorrow.`,
        retryAfterSeconds,
      }
    }
  }

  return { ok: true, remainingToday: DAILY_DEMO_REQUEST_LIMIT - sentToday - 1 }
}
