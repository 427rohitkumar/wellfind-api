import { getPayload } from 'payload'
import config from '@/payload.config'
import { isStaffUser } from '@/lib/permissions'
import { checkExactMatch, findMatchedMonthlyFee, haversineKm } from '@/services/teacherMapService'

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

function formatSubjects(raw: unknown): string {
  if (!Array.isArray(raw)) return ''
  return raw
    .map((s: any) => (typeof s === 'string' ? s : s?.subject || ''))
    .filter(Boolean)
    .join(', ')
}

function isSmartRequest(dr: any): boolean {
  return String(dr?.trackingMode ?? '').toLowerCase() === 'smart' || Boolean(dr?.saasOptIn)
}

export async function GET(request: Request): Promise<Response> {
  try {
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    if (!user) return Response.json({ error: 'Authentication required.' }, { status: 401 })
    if (!isStaffUser(user)) {
      return Response.json({ error: 'Admin access required.' }, { status: 403 })
    }

    const [enquiriesRes, demoReqsRes, liveTeachersRes] = await Promise.all([
      (payload as any).find({
        collection: 'student-enquiries',
        sort: '-createdAt',
        limit: 500,
        depth: 0,
        overrideAccess: true,
      }),
      (payload as any).find({
        collection: 'demo-requests',
        sort: '-createdAt',
        limit: 500,
        depth: 1,
        overrideAccess: true,
      }),
      (payload as any).find({
        collection: 'teacher-profiles',
        where: { isLiveOnMap: { equals: true } },
        limit: 500,
        depth: 0,
        overrideAccess: true,
      }),
    ])
    const liveTeachers = Array.isArray(liveTeachersRes?.docs) ? liveTeachersRes.docs : []
    const enquiryDocs = Array.isArray(enquiriesRes?.docs) ? enquiriesRes.docs : []

    const reqByEnquiry = new Map<number, {
      stage: string
      teacherName: string
      teacherId: number | null
      count: number
      isSmartPlan: boolean
      agreedMonthlyFee: number | null
    }>()
    const pairs: any[] = []

    const rank = (s: string) =>
      s === 'confirmed' ? 4 : s === 'parent_booked' ? 3 : s === 'accepted' ? 2 : s === 'pending' ? 1 : 0

    for (const dr of Array.isArray(demoReqsRes?.docs) ? demoReqsRes.docs : []) {
      const reqObj = typeof dr.requirement === 'object' && dr.requirement ? dr.requirement : null
      const reqId = reqObj ? Number(reqObj.id) : Number(dr.requirement || 0)
      const teacherObj = typeof dr.teacher === 'object' && dr.teacher ? dr.teacher : null
      const teacherName = String(teacherObj?.name ?? 'Teacher')
      const teacherId = Number(teacherObj?.id ?? dr.teacher ?? 0) || null
      const smart = isSmartRequest(dr)

      const stage =
        dr.bookingStatus === 'confirmed'
          ? 'confirmed'
          : dr.bookingStatus === 'parent_booked'
            ? 'parent_booked'
            : dr.status === 'accepted'
              ? 'accepted'
              : dr.status === 'pending'
                ? 'pending'
                : 'closed'

      if (reqId > 0) {
        const prev = reqByEnquiry.get(reqId) || {
          stage: 'searching',
          teacherName: '',
          teacherId: null,
          count: 0,
          isSmartPlan: false,
          agreedMonthlyFee: null,
        }
        prev.count += 1
        if (smart && (stage === 'confirmed' || stage === 'parent_booked' || stage === 'accepted')) {
          prev.isSmartPlan = true
        }
        if (rank(stage) > rank(prev.stage)) {
          prev.stage = stage
          prev.teacherName = teacherName
          prev.teacherId = teacherId
          prev.agreedMonthlyFee = typeof dr.agreedMonthlyFee === 'number' ? dr.agreedMonthlyFee : prev.agreedMonthlyFee
        }
        reqByEnquiry.set(reqId, prev)
      }

      pairs.push({
        id: dr.id,
        teacherId,
        teacherName,
        teacherLocality: String(teacherObj?.locality ?? ''),
        learnerName: String(reqObj?.name ?? 'Learner'),
        learnerPhone: String(reqObj?.phoneNumber ?? ''),
        learnerType: reqObj?.lookingFor === 'self' ? 'Student' : 'Parent',
        studentClass: String(reqObj?.studentClass ?? ''),
        locality: String(reqObj?.locality ?? ''),
        status: String(dr.status ?? 'pending'),
        bookingStatus: String(dr.bookingStatus ?? 'none'),
        trackingMode: smart ? 'smart' : 'normal',
        agreedMonthlyFee: typeof dr.agreedMonthlyFee === 'number' ? dr.agreedMonthlyFee : null,
        createdAt: dr.createdAt ?? null,
        confirmedAt: dr.confirmedAt ?? null,
      })
    }

    // Build peer coordinate list for 5 km student density.
    const peerCoords = enquiryDocs
      .map((d: any) => ({
        id: Number(d.id),
        lat: Number(d.latitude),
        lng: Number(d.longitude),
      }))
      .filter((c: any) => Number.isFinite(c.lat) && Number.isFinite(c.lng) && (c.lat !== 0 || c.lng !== 0))

    const parents: any[] = []
    const students: any[] = []

    for (const doc of enquiryDocs) {
      const match = reqByEnquiry.get(Number(doc.id))
      const lat = Number(doc.latitude)
      const lng = Number(doc.longitude)
      const hasGps = Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)
      const radiusKm = Number(doc.searchRadiusKm) > 0 ? Number(doc.searchRadiusKm) : 3
      let nearbyActiveTeachers = 0
      let matchedActiveTeachers = 0
      let nearbyStudents5km = 0

      if (hasGps) {
        for (const t of liveTeachers) {
          const tLat = Number(t.latitude)
          const tLng = Number(t.longitude)
          if (!Number.isFinite(tLat) || !Number.isFinite(tLng)) continue
          const roadDist = haversineKm(lat, lng, tLat, tLng) * 1.4
          if (roadDist <= radiusKm) {
            nearbyActiveTeachers += 1
            const saasFee = t.saasOptIn ? (Number(t.saasAddonFee) > 0 ? Number(t.saasAddonFee) : 200) : 0
            const baseFee = findMatchedMonthlyFee(t, doc)
            const effectiveFee = baseFee !== null ? baseFee + saasFee : null
            if (checkExactMatch(t, doc, effectiveFee)) {
              matchedActiveTeachers += 1
            }
          }
        }
        for (const peer of peerCoords) {
          if (peer.id === Number(doc.id)) continue
          if (haversineKm(lat, lng, peer.lat, peer.lng) <= 5) {
            nearbyStudents5km += 1
          }
        }
      }

      const stage = match?.stage ?? 'searching'
      const profileComplete = Boolean(hasGps && doc.studentClass && (doc.locality || doc.customLocality))
      let stuckStep: 'confirmed' | 'demo_accepted' | 'awaiting_teacher' | 'searching' | 'profile' = 'searching'
      if (!profileComplete) stuckStep = 'profile'
      else if (stage === 'confirmed') stuckStep = 'confirmed'
      else if (stage === 'accepted') stuckStep = 'demo_accepted'
      else if (stage === 'pending' || stage === 'parent_booked') stuckStep = 'awaiting_teacher'
      else stuckStep = 'searching'

      const isStuck = stuckStep === 'profile' || stuckStep === 'searching' || stuckStep === 'awaiting_teacher'
      const trackingMode = match?.isSmartPlan
        ? 'smart'
        : stage === 'confirmed'
          ? 'normal'
          : 'none'

      const item = {
        id: doc.id,
        name: String(doc.name ?? '—'),
        phoneNumber: String(doc.phoneNumber ?? ''),
        studentClass: String(doc.studentClass ?? ''),
        board: String(doc.board ?? ''),
        subjects: formatSubjects(doc.subjects),
        locality: String(doc.locality ?? doc.customLocality ?? ''),
        preferredTiming: String(doc.preferredTiming ?? 'Flexible'),
        budgetRange: String(doc.budgetRange ?? ''),
        agreedMonthlyFee: match?.agreedMonthlyFee ?? null,
        enquiryStatus: String(doc.enquiryStatus ?? 'new'),
        lookingFor: String(doc.lookingFor ?? 'child'),
        hasGps,
        pairStage: stage,
        stuckStep,
        isStuck,
        trackingMode,
        isSmartPlan: Boolean(match?.isSmartPlan),
        matchedTeacherId: match?.teacherId ?? null,
        matchedTeacherName: match?.teacherName ?? '',
        requestCount: match?.count ?? 0,
        nearbyActiveTeachers,
        matchedActiveTeachers,
        nearbyStudents5km,
        searchRadiusKm: radiusKm,
        createdAt: doc.createdAt ?? null,
      }
      if (doc.lookingFor === 'self') {
        students.push(item)
      } else {
        parents.push(item)
      }
    }

    const confirmedPairs = pairs.filter((p) => p.bookingStatus === 'confirmed').length
    const requestLevelPairs = pairs.filter(
      (p) => p.bookingStatus !== 'confirmed' && (p.status === 'pending' || p.status === 'accepted'),
    ).length
    const parentBookedPairs = pairs.filter((p) => p.bookingStatus === 'parent_booked').length

    const allLearners = [...parents, ...students]
    const learnersWithMatches = allLearners.filter((l) => l.matchedActiveTeachers > 0).length
    const totalMatchedTeachers = allLearners.reduce((sum, l) => sum + l.matchedActiveTeachers, 0)
    const smartPlanCount = allLearners.filter((l) => l.isSmartPlan).length
    const normalPlanCount = allLearners.filter((l) => l.pairStage === 'confirmed' && !l.isSmartPlan).length
    const stuckProfile = allLearners.filter((l) => l.stuckStep === 'profile').length
    const stuckSearching = allLearners.filter((l) => l.stuckStep === 'searching').length
    const stuckAwaiting = allLearners.filter((l) => l.stuckStep === 'awaiting_teacher').length
    const gpsLearners = allLearners.filter((l) => l.hasGps)
    const avgNearbyTeachers = gpsLearners.length > 0
      ? Number((gpsLearners.reduce((s, l) => s + l.nearbyActiveTeachers, 0) / gpsLearners.length).toFixed(1))
      : 0
    const avgNearbyStudents = gpsLearners.length > 0
      ? Number((gpsLearners.reduce((s, l) => s + l.nearbyStudents5km, 0) / gpsLearners.length).toFixed(1))
      : 0

    return Response.json({
      success: true,
      data: {
        stats: {
          totalParents: parents.length,
          totalStudents: students.length,
          totalLearners: allLearners.length,
          confirmedPairs,
          requestLevelPairs,
          parentBookedPairs,
          smartPlanCount,
          normalPlanCount,
          stuckCount: stuckProfile + stuckSearching + stuckAwaiting,
          stuckByStep: { profile: stuckProfile, searching: stuckSearching, awaitingTeacher: stuckAwaiting },
          learnersWithMatches,
          totalMatchedTeachers,
          avgNearbyTeachers,
          avgNearbyStudents,
        },
        parents,
        students,
        pairs,
      },
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load Model 2 learners & pairs.'
    return Response.json({ error: message }, { status: 500 })
  }
}
