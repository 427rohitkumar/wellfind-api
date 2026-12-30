import { getPayload } from 'payload'
import config from '@/payload.config'
import { isStaffUser } from '@/lib/permissions'

export async function OPTIONS(): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With',
    },
  })
}

function docUrl(doc: unknown): string | null {
  if (!doc || typeof doc !== 'object') return null
  const url = (doc as { url?: unknown }).url
  return typeof url === 'string' && url.trim() ? url.trim() : null
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (v: number) => (v * Math.PI) / 180
  const R = 6371
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2)
    + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2)
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function extractId(ref: unknown): number | null {
  if (typeof ref === 'number' && Number.isFinite(ref)) return ref
  if (typeof ref === 'string' && ref.trim() && Number.isFinite(Number(ref))) return Number(ref)
  if (ref && typeof ref === 'object') {
    const id = (ref as { id?: unknown }).id
    if (typeof id === 'number' && Number.isFinite(id)) return id
    if (typeof id === 'string' && id.trim() && Number.isFinite(Number(id))) return Number(id)
  }
  return null
}

function extractCoords(doc: any): { lat: number; lng: number } | null {
  const lat = Number(doc?.latitude ?? doc?.lat ?? doc?.location?.latitude ?? doc?.location?.lat)
  const lng = Number(doc?.longitude ?? doc?.lng ?? doc?.location?.longitude ?? doc?.location?.lng)
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return null
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null
  return { lat, lng }
}

const ACTIVE_PAIR_STATUSES = new Set(['confirmed', 'active', 'enrolled', 'teaching'])

export async function GET(request: Request): Promise<Response> {
  try {
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    if (!user) return Response.json({ error: 'Authentication required.' }, { status: 401 })
    if (!isStaffUser(user)) {
      return Response.json({ error: 'Admin access required.' }, { status: 403 })
    }

    const [teachersRes, demoRes, enquiriesRes] = await Promise.all([
      (payload as any).find({
        collection: 'teacher-profiles',
        sort: '-createdAt',
        limit: 500,
        depth: 1,
        overrideAccess: true,
      }),
      (payload as any).find({
        collection: 'demo-requests',
        limit: 1000,
        depth: 0,
        overrideAccess: true,
      }).catch(() => ({ docs: [] })),
      (payload as any).find({
        collection: 'student-enquiries',
        limit: 1000,
        depth: 0,
        overrideAccess: true,
      }).catch(() => ({ docs: [] })),
    ])

    const docs = Array.isArray(teachersRes?.docs) ? teachersRes.docs : []
    const demoDocs = Array.isArray(demoRes?.docs) ? demoRes.docs : []
    const enquiryDocs = Array.isArray(enquiriesRes?.docs) ? enquiriesRes.docs : []

    // Build student coordinate pool for real 5 km density count.
    const studentCoords: { lat: number; lng: number }[] = []
    for (const eq of enquiryDocs) {
      const c = extractCoords(eq)
      if (c) studentCoords.push(c)
    }

    // Aggregate paired students, smart-plan students, and pending demo requests per teacher (by profileId OR userId).
    const pairStatsByProfile = new Map<number, { paired: number; smart: number; pending: number }>()
    const pairStatsByUser = new Map<number, { paired: number; smart: number; pending: number }>()
    const bump = (map: Map<number, { paired: number; smart: number; pending: number }>, key: number | null, field: 'paired' | 'smart' | 'pending') => {
      if (!key) return
      const cur = map.get(key) || { paired: 0, smart: 0, pending: 0 }
      cur[field] += 1
      map.set(key, cur)
    }

    for (const dr of demoDocs) {
      const status = String(dr?.status ?? '').toLowerCase()
      const profileId = extractId(dr?.teacherProfile) ?? extractId(dr?.teacher)
      const userId = extractId(dr?.teacherUser)
      const isSmart = String(dr?.trackingMode ?? '').toLowerCase() === 'smart' || Boolean(dr?.saasOptIn)
      if (ACTIVE_PAIR_STATUSES.has(status)) {
        bump(pairStatsByProfile, profileId, 'paired')
        bump(pairStatsByUser, userId, 'paired')
        if (isSmart) {
          bump(pairStatsByProfile, profileId, 'smart')
          bump(pairStatsByUser, userId, 'smart')
        }
      } else if (status === 'pending' || status === 'requested' || status === 'accepted' || status === 'demo_scheduled') {
        bump(pairStatsByProfile, profileId, 'pending')
        bump(pairStatsByUser, userId, 'pending')
      }
    }

    const teachers = docs.map((t: any) => {
      const kyc = t.kyc && typeof t.kyc === 'object' ? t.kyc : {}
      const regFee = t.registrationFee && typeof t.registrationFee === 'object' ? t.registrationFee : {}
      const feePaid = Boolean(t.isLiveOnMap) || regFee.status === 'paid'
      const aadhaarUploaded = Boolean(kyc.aadhaarDocument)
      const qualificationUploaded = Boolean(kyc.qualificationDocument)
      const saasOptIn = Boolean(t.saasOptIn)
      const coords = extractCoords(t)

      const profileComplete = Boolean(
        t.qualification
        && t.primarySubject
        && t.classLevels
        && t.locality
        && coords,
      )
      const docsComplete = aadhaarUploaded && qualificationUploaded
      const rawKycStatus = String(kyc.status ?? 'pending').toLowerCase()
      // Never report a teacher as KYC-verified when required documents are missing.
      const effectiveKycStatus = !docsComplete && rawKycStatus === 'verified' ? 'unverified' : rawKycStatus
      const isVerified = effectiveKycStatus === 'verified'
      let onboardingStep: 'live' | 'unverified' | 'payment' | 'profile' = 'live'
      if (!profileComplete) onboardingStep = 'profile'
      else if (!feePaid) onboardingStep = 'payment'
      else if (!docsComplete || !isVerified) onboardingStep = 'unverified'
      const isStuck = onboardingStep === 'profile' || onboardingStep === 'payment'

      const pByProfile = pairStatsByProfile.get(Number(t.id))
      const uId = extractId(t.user)
      const pByUser = uId ? pairStatsByUser.get(uId) : undefined
      const pairedStudentsCount = Math.max(pByProfile?.paired ?? 0, pByUser?.paired ?? 0)
      const smartStudentsCount = Math.max(pByProfile?.smart ?? 0, pByUser?.smart ?? 0)
      const pendingRequestsCount = Math.max(pByProfile?.pending ?? 0, pByUser?.pending ?? 0)

      let nearbyStudents5km = 0
      if (coords && studentCoords.length > 0) {
        for (const sc of studentCoords) {
          if (haversineKm(coords.lat, coords.lng, sc.lat, sc.lng) <= 5) {
            nearbyStudents5km += 1
          }
        }
      }

      return {
        id: t.id,
        name: String(t.name ?? '—'),
        mobile: String(t.mobile ?? ''),
        email: String(t.email ?? ''),
        locality: String(t.locality ?? ''),
        qualification: String(t.qualification ?? ''),
        experienceYears: String(t.experienceYears ?? ''),
        primarySubject: String(t.primarySubject ?? ''),
        classLevels: String(t.classLevels ?? ''),
        boards: String(t.boards ?? ''),
        teachingSchedule: String(t.teachingSchedule ?? ''),
        gender: String(t.gender ?? '').trim().toLowerCase(),
        hasGps: Boolean(coords),
        feePaid,
        planType: t.planType ?? null,
        isLiveOnMap: Boolean(t.isLiveOnMap),
        registrationFeeStatus: String(regFee.status ?? (feePaid ? 'paid' : 'unpaid')),
        saasOptIn,
        saasAddonFee: saasOptIn ? (Number(t.saasAddonFee) > 0 ? Number(t.saasAddonFee) : 200) : 0,
        onboardingStep,
        isStuck,
        pairedStudentsCount,
        smartStudentsCount,
        pendingRequestsCount,
        nearbyStudents5km,
        kyc: {
          status: effectiveKycStatus,
          rawStatus: rawKycStatus,
          aadhaarStatus: String(kyc.aadhaarStatus ?? (aadhaarUploaded ? 'uploaded' : 'missing')),
          qualificationStatus: String(kyc.qualificationStatus ?? (qualificationUploaded ? 'uploaded' : 'missing')),
          aadhaarUploaded,
          qualificationUploaded,
          aadhaarUrl: docUrl(kyc.aadhaarDocument),
          qualificationUrl: docUrl(kyc.qualificationDocument),
          reviewNotes: String(kyc.reviewNotes ?? ''),
        },
        createdAt: t.createdAt ?? null,
      }
    })

    const total = teachers.length
    const feePaid = teachers.filter((t: any) => t.feePaid).length
    const docsUploaded = teachers.filter((t: any) => t.kyc.aadhaarUploaded && t.kyc.qualificationUploaded).length
    const docsVerified = teachers.filter((t: any) => t.kyc.status === 'verified').length
    const docsPendingReview = teachers.filter((t: any) => t.kyc.status === 'pending' && (t.kyc.aadhaarUploaded || t.kyc.qualificationUploaded)).length
    const maleCount = teachers.filter((t: any) => t.gender === 'male').length
    const femaleCount = teachers.filter((t: any) => t.gender === 'female').length
    const otherGenderCount = total - maleCount - femaleCount
    const saasEnabled = teachers.filter((t: any) => t.saasOptIn).length
    const liveCount = teachers.filter((t: any) => !t.isStuck).length
    const stuckCount = teachers.filter((t: any) => t.isStuck).length
    const unverifiedCount = teachers.filter((t: any) => !t.isStuck && t.onboardingStep === 'unverified').length
    const stuckProfile = teachers.filter((t: any) => t.onboardingStep === 'profile').length
    const stuckPayment = teachers.filter((t: any) => t.onboardingStep === 'payment').length
    const pairedTeachersCount = teachers.filter((t: any) => t.pairedStudentsCount > 0).length
    const totalPairedStudents = teachers.reduce((acc: number, t: any) => acc + t.pairedStudentsCount, 0)
    const smartTeachersCount = teachers.filter((t: any) => t.smartStudentsCount > 0).length
    const totalSmartStudents = teachers.reduce((acc: number, t: any) => acc + t.smartStudentsCount, 0)
    const gpsTeachers = teachers.filter((t: any) => t.hasGps)
    const avgNearbyDensity = gpsTeachers.length > 0
      ? Number((gpsTeachers.reduce((acc: number, t: any) => acc + t.nearbyStudents5km, 0) / gpsTeachers.length).toFixed(1))
      : 0

    return Response.json({
      success: true,
      data: {
        stats: {
          total,
          liveCount,
          stuckCount,
          unverifiedCount,
          stuckByStep: { profile: stuckProfile, payment: stuckPayment },
          feePaid,
          feeUnpaid: total - feePaid,
          docsUploaded,
          docsMissing: total - docsUploaded,
          docsVerified,
          docsPendingReview,
          genderStats: { male: maleCount, female: femaleCount, other: otherGenderCount },
          saasEnabled,
          leadOnly: total - saasEnabled,
          pairedTeachersCount,
          totalPairedStudents,
          smartTeachersCount,
          totalSmartStudents,
          avgNearbyDensity,
          totalStudentLeadsWithGps: studentCoords.length,
        },
        teachers,
      },
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load Model 2 teachers.'
    return Response.json({ error: message }, { status: 500 })
  }
}
