import type { Payload } from 'payload'
import { computeOnlineMatchPercent, normalizeTeachingMode } from '@/lib/onlineClass'
import { phoneLookupKey } from '@/lib/phoneOtp'

export type AvailabilityColor = 'green' | 'yellow' | 'red'

export interface ClassFeeEntry {
  studentClass: string
  board: string
  monthlyFee: number
}

export interface TeacherReviewItem {
  parentName: string
  rating: number
  comment: string
  createdAt: string | null
}

export interface MapTeacherItem {
  id: number
  name: string
  gender: string | null
  avatar: string | null
  qualification: string | null
  qualificationVerified: boolean
  experienceYears: string | null
  primarySubject: string | null
  classLevels: string | null
  boards: string | null
  availability: string | null
  expectedMonthlyFee: string | null
  teachingSchedule: string | null
  classFeeMatrix: ClassFeeEntry[]
  matchedMonthlyFee: number | null
  saasOptIn: boolean
  saasAddonFee: number
  sampleVideoUrl: string | null
  teachingHighlight: string | null
  ratingAvg: number
  reviewCount: number
  attendancePercent: number
  reliabilityLabel: string
  reviews: TeacherReviewItem[]
  locality: string | null
  latitude?: number
  longitude?: number
  distanceKm: number
  isExactMatch: boolean
  activeStudentsCount: number
  availabilityColor: AvailabilityColor
  teachingMode?: 'offline' | 'online' | 'both'
  matchPercent?: number
  subjects?: string | null
  board?: string | null
  studentClass?: string | null
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180
}

/**
 * Great-circle Haversine distance in kilometers between two GPS coordinates.
 */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return Math.round(R * c * 100) / 100
}

function csvTokens(val: unknown): string[] {
  return String(val ?? '')
    .toLowerCase()
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)
}

export function findMatchedMonthlyFee(teacher: any, req: any): number | null {
  const matrix = Array.isArray(teacher.classFeeMatrix) ? teacher.classFeeMatrix : []
  if (matrix.length === 0 || !req) return null
  const reqClass = String(req.studentClass ?? '').trim().toLowerCase()
  const reqBoard = String(req.board ?? '').trim().toLowerCase()

  const exact = matrix.find(
    (row: any) =>
      String(row?.studentClass ?? '').trim().toLowerCase() === reqClass &&
      (!reqBoard || String(row?.board ?? '').trim().toLowerCase() === reqBoard),
  )
  if (exact && typeof exact.monthlyFee === 'number') return exact.monthlyFee

  const classOnly = matrix.find(
    (row: any) => String(row?.studentClass ?? '').trim().toLowerCase() === reqClass,
  )
  return classOnly && typeof classOnly.monthlyFee === 'number' ? classOnly.monthlyFee : null
}

function budgetRangeBounds(budgetRange: string): { min: number; max: number } | null {
  const nums = budgetRange.replace(/,/g, '').match(/\d+/g)?.map(Number).filter(Number.isFinite) ?? []
  if (nums.length >= 2) return { min: nums[0], max: nums[1] }
  if (nums.length === 1 && budgetRange.includes('+')) return { min: nums[0], max: Number.POSITIVE_INFINITY }
  return null
}

export function checkExactMatch(teacher: any, req: any, matchedFee: number | null): boolean {
  if (!req) return false

  const reqClass = String(req.studentClass ?? '').trim().toLowerCase()
  const teacherClasses = csvTokens(teacher.classLevels)
  const classOk = !reqClass || teacherClasses.some(c => c === reqClass || c.includes('all'))

  const reqSubjects: string[] = Array.isArray(req.subjects)
    ? req.subjects.map((s: any) => String(typeof s === 'string' ? s : s?.subject ?? '').trim().toLowerCase()).filter(Boolean)
    : []
  const teacherSubjects = csvTokens(teacher.primarySubject)
  const subjectOk =
    reqSubjects.length === 0 ||
    teacherSubjects.some(ts => ts.includes('all') || reqSubjects.some(rs => ts.includes(rs) || rs.includes(ts)))

  const reqBoard = String(req.board ?? '').trim().toLowerCase()
  const teacherBoards = csvTokens(teacher.boards)
  const boardOk = !reqBoard || teacherBoards.length === 0 || teacherBoards.includes(reqBoard) || teacherBoards.includes('all')

  const reqBudget = String(req.budgetRange ?? '').trim()
  let budgetOk = true
  if (reqBudget) {
    const bounds = budgetRangeBounds(reqBudget)
    if (matchedFee != null && bounds) {
      budgetOk = matchedFee <= bounds.max
    } else {
      const teacherFee = String(teacher.expectedMonthlyFee ?? '').trim().toLowerCase()
      budgetOk = !teacherFee || reqBudget.toLowerCase() === teacherFee
    }
  }

  return classOk && subjectOk && boardOk && budgetOk
}

function availabilityFromCount(count: number): AvailabilityColor {
  if (count <= 0) return 'green'
  if (count <= 2) return 'yellow'
  return 'red'
}

export async function getTeachersForParentMap(
  payload: Payload,
  user: any,
  input: { mode?: 'offline' | 'online'; lat?: number | null; lng?: number | null; radiusKm?: number },
) {
  const mode: 'offline' | 'online' = input.mode === 'online' ? 'online' : 'offline'
  const byUser = await (payload as any).find({
    collection: 'student-enquiries',
    where: { parentUser: { equals: user.id } },
    sort: '-updatedAt',
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })

  let reqDoc = byUser.docs[0] ?? null
  if (!reqDoc && user.phone) {
    const tail10 = phoneLookupKey(String(user.phone))
    const byPhone = await (payload as any).find({
      collection: 'student-enquiries',
      where: tail10.length === 10 ? { phoneNumber: { like: tail10 } } : { phoneNumber: { equals: user.phone } },
      sort: '-updatedAt',
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    reqDoc = byPhone.docs[0] ?? null
  }

  const centerLat = input.lat ?? (typeof reqDoc?.latitude === 'number' ? reqDoc.latitude : null)
  const centerLng = input.lng ?? (typeof reqDoc?.longitude === 'number' ? reqDoc.longitude : null)
  const radiusKm = input.radiusKm && Number.isFinite(input.radiusKm) ? Math.max(0.5, Math.min(25, input.radiusKm)) : 2.5

  if (mode === 'offline' && (centerLat == null || centerLng == null)) {
    return {
      mode,
      center: null,
      radiusKm,
      requirement: reqDoc,
      teachers: [] as MapTeacherItem[],
    }
  }

  const [teachersRes, confirmedDrRes] = await Promise.all([
    (payload as any).find({
      collection: 'teacher-profiles',
      where: mode === 'online'
        ? {
            and: [
              { isLiveOnMap: { equals: true } },
              { teachingMode: { in: ['online', 'both'] } },
            ],
          }
        : {
            isLiveOnMap: { equals: true },
          },
      limit: 200,
      depth: 1,
      overrideAccess: true,
    }),
    (payload as any).find({
      collection: 'demo-requests',
      where: {
        bookingStatus: { equals: 'confirmed' },
      },
      limit: 500,
      depth: 0,
      overrideAccess: true,
    }),
  ])

  const confirmedCountByTeacher = new Map<number, number>()
  for (const dr of Array.isArray(confirmedDrRes?.docs) ? confirmedDrRes.docs : []) {
    const tid = typeof dr.teacher === 'object' ? dr.teacher?.id : dr.teacher
    if (tid) confirmedCountByTeacher.set(Number(tid), (confirmedCountByTeacher.get(Number(tid)) || 0) + 1)
  }

  const ROAD_DETOUR_FACTOR = 1.4
  const teachers: MapTeacherItem[] = []
  for (const t of teachersRes.docs) {
    const tTeachingMode = normalizeTeachingMode(t.teachingMode)
    let distanceKm = 0
    if (mode === 'offline') {
      if (typeof t.latitude !== 'number' || typeof t.longitude !== 'number') continue
      const airKm = haversineKm(centerLat!, centerLng!, t.latitude, t.longitude)
      distanceKm = Math.round(airKm * ROAD_DETOUR_FACTOR * 100) / 100
      if (distanceKm > radiusKm) continue
    } else if (tTeachingMode !== 'online' && tTeachingMode !== 'both') {
      continue
    }

    const allocCount = Array.isArray(t.studentAllocation)
      ? t.studentAllocation.filter((a: any) => a?.allocationStatus === 'active').length
      : 0
    const activeCount = Math.max(allocCount, confirmedCountByTeacher.get(Number(t.id)) || 0)
    const saasOptIn = Boolean(t.saasOptIn)
    const saasAddonFee = saasOptIn ? (Number(t.saasAddonFee) > 0 ? Number(t.saasAddonFee) : 200) : 0
    const baseMatchedFee = findMatchedMonthlyFee(t, reqDoc)
    const matchedMonthlyFee = baseMatchedFee !== null ? baseMatchedFee + saasAddonFee : null
    const attendancePercent =
      typeof t.attendancePercent === 'number' && Number.isFinite(t.attendancePercent)
        ? Math.max(0, Math.min(100, Math.round(t.attendancePercent)))
        : 100
    const ratingAvg =
      typeof t.ratingAvg === 'number' && Number.isFinite(t.ratingAvg)
        ? Math.round(t.ratingAvg * 10) / 10
        : 0
    const reviewCount =
      typeof t.reviewCount === 'number' && Number.isFinite(t.reviewCount) ? Math.max(0, t.reviewCount) : 0
    const reviews: TeacherReviewItem[] = Array.isArray(t.reviews)
      ? t.reviews
          .map((r: any) => ({
            parentName: String(r?.parentName ?? 'Parent').trim() || 'Parent',
            rating: Number(r?.rating ?? 5),
            comment: String(r?.comment ?? '').trim(),
            createdAt: r?.createdAt ? String(r.createdAt) : null,
          }))
          .filter((r: TeacherReviewItem) => r.comment.length > 0)
      : []
    const reliabilityLabel =
      attendancePercent >= 95 ? 'Highly Reliable' : attendancePercent >= 85 ? 'Reliable' : 'Building Track'
    const matrix: ClassFeeEntry[] = Array.isArray(t.classFeeMatrix)
      ? t.classFeeMatrix.map((row: any) => ({
          studentClass: String(row?.studentClass ?? ''),
          board: String(row?.board ?? ''),
          monthlyFee: Number(row?.monthlyFee ?? 0),
        }))
      : []

    const tUser = typeof t.user === 'object' && t.user ? t.user : null
    const rawAvatar = t.profilePhotoUrl || t.avatarUrl || tUser?.avatar || null
    const avatar = typeof rawAvatar === 'string' && rawAvatar.trim() ? rawAvatar.trim() : null

    teachers.push({
      id: t.id,
      name: t.name,
      gender: t.gender ?? null,
      avatar,
      qualification: t.qualification ?? null,
      qualificationVerified: Boolean(
        t.kyc?.status === 'verified' &&
        (
          t.kyc?.aadhaarDocument ||
          t.kyc?.qualificationDocument ||
          t.kyc?.aadhaarStatus === 'verified' ||
          t.kyc?.qualificationStatus === 'verified' ||
          t.kyc?.aadhaarStatus === 'uploaded' ||
          t.kyc?.qualificationStatus === 'uploaded' ||
          t.kyc?.reviewedAt
        ),
      ),
      experienceYears: t.experienceYears ?? null,
      primarySubject: t.primarySubject ?? null,
      classLevels: t.classLevels ?? null,
      boards: t.boards ?? null,
      availability: t.availability ?? null,
      expectedMonthlyFee: t.expectedMonthlyFee ?? null,
      teachingSchedule: t.teachingSchedule ?? null,
      classFeeMatrix: matrix,
      matchedMonthlyFee,
      saasOptIn,
      saasAddonFee,
      sampleVideoUrl: t.sampleVideoUrl ? String(t.sampleVideoUrl) : null,
      teachingHighlight: (t.teachingHighlight || t.applicantNotes) ? String(t.teachingHighlight || t.applicantNotes) : null,
      ratingAvg,
      reviewCount: reviewCount || reviews.length,
      attendancePercent,
      reliabilityLabel,
      reviews,
      locality: t.locality ?? null,
      ...(mode === 'offline' ? { latitude: t.latitude, longitude: t.longitude } : {}),
      distanceKm,
      isExactMatch: checkExactMatch(t, reqDoc, matchedMonthlyFee),
      activeStudentsCount: activeCount,
      availabilityColor: availabilityFromCount(activeCount),
      teachingMode: tTeachingMode,
      ...(mode === 'online'
        ? {
            matchPercent: computeOnlineMatchPercent({
              teacherClasses: t.classLevels,
              teacherSubjects: t.primarySubject,
              teacherBoards: t.boards,
              studentClass: reqDoc?.studentClass,
              studentSubjects: reqDoc?.subjects,
              studentBoard: reqDoc?.board,
            }),
            subjects: t.primarySubject ?? null,
            board: t.boards ?? null,
            studentClass: t.classLevels ?? null,
          }
        : {}),
    })
  }

  teachers.sort((a, b) => {
    if (mode === 'online') {
      const mDiff = (b.matchPercent ?? 0) - (a.matchPercent ?? 0)
      if (mDiff !== 0) return mDiff
      return (b.ratingAvg ?? 0) - (a.ratingAvg ?? 0)
    }
    if (a.isExactMatch !== b.isExactMatch) return a.isExactMatch ? -1 : 1
    return a.distanceKm - b.distanceKm
  })

  return {
    mode,
    center: mode === 'offline' && centerLat != null && centerLng != null
      ? { latitude: centerLat, longitude: centerLng, locality: reqDoc?.locality ?? null }
      : null,
    radiusKm: mode === 'online' ? 0 : radiusKm,
    requirement: reqDoc,
    teachers,
  }
}
