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

function fmtDateDMY(raw: unknown): string {
  if (!raw) return ''
  const s = String(raw)
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) return `${m[3]}-${m[2]}-${m[1]}`
  const d = new Date(s)
  if (Number.isNaN(d.getTime())) return ''
  return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`
}

function formatSubjects(raw: unknown): string {
  if (!Array.isArray(raw)) return ''
  return raw
    .map((s: any) => (typeof s === 'string' ? s : s?.subject || ''))
    .filter(Boolean)
    .join(', ')
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const { id } = await context.params
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    if (!user) return Response.json({ error: 'Authentication required.' }, { status: 401 })
    if (!isStaffUser(user)) {
      return Response.json({ error: 'Admin access required.' }, { status: 403 })
    }

    const enquiryId = Number(id)
    if (!Number.isFinite(enquiryId) || enquiryId <= 0) {
      return Response.json({ error: 'Invalid learner ID.' }, { status: 400 })
    }

    const doc = await (payload as any).findByID({
      collection: 'student-enquiries',
      id: enquiryId,
      depth: 0,
      overrideAccess: true,
    }).catch(() => null)
    if (!doc) return Response.json({ error: 'Learner not found.' }, { status: 404 })

    const [demoRes, liveTeachersRes, allEnquiriesRes] = await Promise.all([
      (payload as any).find({
        collection: 'demo-requests',
        where: { requirement: { equals: enquiryId } },
        sort: '-createdAt',
        limit: 100,
        depth: 1,
        overrideAccess: true,
      }).catch(() => ({ docs: [] })),
      (payload as any).find({
        collection: 'teacher-profiles',
        where: { isLiveOnMap: { equals: true } },
        limit: 500,
        depth: 0,
        overrideAccess: true,
      }).catch(() => ({ docs: [] })),
      (payload as any).find({
        collection: 'student-enquiries',
        limit: 500,
        depth: 0,
        overrideAccess: true,
      }).catch(() => ({ docs: [] })),
    ])

    const demoDocs = Array.isArray(demoRes?.docs) ? demoRes.docs : []
    const demoIds = demoDocs.map((d: any) => Number(d.id)).filter((n: number) => Number.isFinite(n) && n > 0)

    const [paymentsRes, sessionsRes, syllabusRes, testsRes] = demoIds.length > 0
      ? await Promise.all([
          (payload as any).find({
            collection: 'tuition-fee-payments',
            where: { demoRequest: { in: demoIds } },
            sort: '-createdAt',
            limit: 100,
            depth: 0,
            overrideAccess: true,
          }).catch(() => ({ docs: [] })),
          (payload as any).find({
            collection: 'tuition-daily-sessions',
            where: { demoRequest: { in: demoIds } },
            sort: '-sessionDate',
            limit: 200,
            depth: 0,
            overrideAccess: true,
          }).catch(() => ({ docs: [] })),
          (payload as any).find({
            collection: 'tuition-syllabus-items',
            where: { demoRequest: { in: demoIds } },
            limit: 200,
            depth: 0,
            overrideAccess: true,
          }).catch(() => ({ docs: [] })),
          (payload as any).find({
            collection: 'tuition-tests',
            where: { demoRequest: { in: demoIds } },
            limit: 100,
            depth: 0,
            overrideAccess: true,
          }).catch(() => ({ docs: [] })),
        ])
      : [{ docs: [] }, { docs: [] }, { docs: [] }, { docs: [] }]

    const lat = Number(doc.latitude)
    const lng = Number(doc.longitude)
    const hasGps = Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)
    const radiusKm = Number(doc.searchRadiusKm) > 0 ? Number(doc.searchRadiusKm) : 3
    let nearbyActiveTeachers = 0
    let matchedActiveTeachers = 0
    let nearbyStudents5km = 0
    const matchedTeachersList: any[] = []

    if (hasGps) {
      for (const t of Array.isArray(liveTeachersRes?.docs) ? liveTeachersRes.docs : []) {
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
            matchedTeachersList.push({
              id: Number(t.id),
              name: String(t.name ?? 'Teacher'),
              mobile: String(t.mobile ?? ''),
              locality: String(t.locality ?? ''),
              primarySubject: String(t.primarySubject ?? ''),
              distanceKm: Number(roadDist.toFixed(1)),
              estimatedFee: effectiveFee,
              saasOptIn: Boolean(t.saasOptIn),
            })
          }
        }
      }
      matchedTeachersList.sort((a, b) => a.distanceKm - b.distanceKm)
      for (const peer of Array.isArray(allEnquiriesRes?.docs) ? allEnquiriesRes.docs : []) {
        if (Number(peer.id) === enquiryId) continue
        const pLat = Number(peer.latitude)
        const pLng = Number(peer.longitude)
        if (!Number.isFinite(pLat) || !Number.isFinite(pLng) || (pLat === 0 && pLng === 0)) continue
        if (haversineKm(lat, lng, pLat, pLng) <= 5) nearbyStudents5km += 1
      }
    }

    const pairs = demoDocs.map((dr: any) => {
      const tObj = typeof dr.teacher === 'object' && dr.teacher ? dr.teacher : null
      const smart = String(dr.trackingMode ?? '').toLowerCase() === 'smart' || Boolean(dr.saasOptIn)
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
      return {
        id: dr.id,
        teacherId: Number(tObj?.id ?? dr.teacher ?? 0) || null,
        teacherName: String(tObj?.name ?? 'Teacher'),
        teacherMobile: String(tObj?.mobile ?? ''),
        teacherLocality: String(tObj?.locality ?? ''),
        stage,
        initiatedBy: String(dr.initiatedBy ?? 'parent'),
        status: String(dr.status ?? 'pending'),
        bookingStatus: String(dr.bookingStatus ?? 'none'),
        trackingMode: smart ? 'smart' : 'normal',
        agreedMonthlyFee: typeof dr.agreedMonthlyFee === 'number' ? dr.agreedMonthlyFee : null,
        startedAt: fmtDateDMY(dr.classStartedAt || dr.confirmedAt || dr.createdAt),
        createdAt: fmtDateDMY(dr.createdAt),
      }
    })

    const hasConfirmed = pairs.some((p: any) => p.stage === 'confirmed')
    const hasSmart = pairs.some((p: any) => p.trackingMode === 'smart' && (p.stage === 'confirmed' || p.stage === 'parent_booked' || p.stage === 'accepted'))
    const profileComplete = Boolean(hasGps && doc.studentClass && (doc.locality || doc.customLocality))
    let stuckStep = 'searching'
    if (!profileComplete) stuckStep = 'profile'
    else if (hasConfirmed) stuckStep = 'confirmed'
    else if (pairs.some((p: any) => p.stage === 'accepted')) stuckStep = 'demo_accepted'
    else if (pairs.some((p: any) => p.stage === 'pending' || p.stage === 'parent_booked')) stuckStep = 'awaiting_teacher'

    const payments = (Array.isArray(paymentsRes?.docs) ? paymentsRes.docs : []).map((p: any) => ({
      id: p.id,
      amountPaid: Number(p.amountPaid || 0),
      method: String(p.paymentMethod || 'online'),
      receiptNumber: String(p.receiptNumber || ''),
      monthKey: String(p.monthKey || ''),
      paidAt: fmtDateDMY(p.paidAt || p.createdAt),
      verified: Boolean(p.parentConfirmed && p.teacherConfirmed),
    }))
    const totalPaid = payments.reduce((sum: number, p: any) => sum + p.amountPaid, 0)
    const sessionDocs = Array.isArray(sessionsRes?.docs) ? sessionsRes.docs : []
    const syllabusDocs = Array.isArray(syllabusRes?.docs) ? syllabusRes.docs : []
    const testDocs = Array.isArray(testsRes?.docs) ? testsRes.docs : []
    const sessionsCompleted = sessionDocs.filter((s: any) => s.status === 'completed').length
    const syllabusCompleted = syllabusDocs.filter((s: any) => s.status === 'completed').length
    const syllabusTotal = syllabusDocs.length
    const syllabusPercent = syllabusTotal > 0 ? Math.round((syllabusCompleted / syllabusTotal) * 100) : 0
    const testsCount = testDocs.length
    const testAverage = testsCount > 0
      ? Math.round(testDocs.reduce((acc: number, t: any) => acc + Number(t.percentage || 0), 0) / testsCount)
      : null
    const weakTopicsCount = testDocs.filter((t: any) => Boolean(t.isWeakTopic) || Number(t.percentage || 0) < 60).length
    const primaryDemo = demoDocs.find((d: any) => d.bookingStatus === 'confirmed') || demoDocs[0] || null
    const demoDays = Number(primaryDemo?.demoDays || 0)
    const demoCount = Array.isArray(primaryDemo?.demoDatesCompleted) ? primaryDemo.demoDatesCompleted.length : 0

    return Response.json({
      success: true,
      data: {
        learner: {
          id: doc.id,
          name: String(doc.name ?? '—'),
          phoneNumber: String(doc.phoneNumber ?? ''),
          lookingFor: String(doc.lookingFor ?? 'child'),
          studentClass: String(doc.studentClass ?? ''),
          board: String(doc.board ?? ''),
          subjects: formatSubjects(doc.subjects),
          locality: String(doc.locality ?? doc.customLocality ?? ''),
          locationAddress: String(doc.locationAddress ?? '').trim(),
          latitude: hasGps ? lat : null,
          longitude: hasGps ? lng : null,
          preferredTiming: String(doc.preferredTiming ?? 'Flexible'),
          budgetRange: String(doc.budgetRange ?? ''),
          genderPreference: String(doc.preferredTeacherGender ?? doc.teacherGenderPreference ?? '').trim(),
          specialNotes: String(doc.specialRequirements ?? doc.notes ?? '').trim(),
          enquiryStatus: String(doc.enquiryStatus ?? 'new'),
          hasGps,
          searchRadiusKm: radiusKm,
          stuckStep,
          isSmartPlan: hasSmart,
          createdAt: fmtDateDMY(doc.createdAt),
        },
        density: {
          nearbyActiveTeachers,
          matchedActiveTeachers,
          nearbyStudents5km,
          searchRadiusKm: radiusKm,
        },
        summary: {
          totalPairs: pairs.length,
          confirmedPairs: pairs.filter((p: any) => p.stage === 'confirmed').length,
          totalPaid,
          sessionsCompleted,
        },
        smartSnapshot: {
          sessionsCompleted,
          syllabusCompleted,
          syllabusTotal,
          syllabusPercent,
          testsCount,
          testAverage,
          weakTopicsCount,
          preferredSlot: String(primaryDemo?.preferredSlot ?? '').split('·')[0]?.trim() || '',
          demoDays,
          demoCount,
        },
        matchedTeachersList,
        pairs,
        payments,
      },
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load learner details.'
    return Response.json({ error: message }, { status: 500 })
  }
}
