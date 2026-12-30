import { getPayload } from 'payload'
import config from '@/payload.config'
import { extractRoles } from '@/lib/auth'
import { phoneLookupKey } from '@/lib/phoneOtp'
import { haversineKm } from '@/services/teacherMapService'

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

function roundPrivacyCoord(val: number): number {
  return Math.round(val * 1000) / 1000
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

    const own = await findOwnTeacherProfile(payload, user)
    const centerLat = typeof own?.latitude === 'number' && Number.isFinite(own.latitude) ? own.latitude : 25.5941
    const centerLng = typeof own?.longitude === 'number' && Number.isFinite(own.longitude) ? own.longitude : 85.1376
    const radiusKm = typeof own?.serviceRadiusKm === 'number' && own.serviceRadiusKm > 0 ? own.serviceRadiusKm : 5
    const locality = String(own?.locality ?? 'Patna').trim() || 'Patna'

    const [enquiriesRes, teachersRes, demoReqsRes] = await Promise.all([
      payload.find({
        collection: 'student-enquiries',
        where: {
          and: [
            { latitude: { exists: true } },
            { longitude: { exists: true } },
          ],
        },
        limit: 200,
        depth: 0,
        overrideAccess: true,
      }),
      payload.find({
        collection: 'teacher-profiles',
        where: {
          and: [
            { isLiveOnMap: { equals: true } },
            { latitude: { exists: true } },
            { longitude: { exists: true } },
          ],
        },
        limit: 200,
        depth: 0,
        overrideAccess: true,
      }),
      payload.find({
        collection: 'demo-requests',
        limit: 500,
        depth: 0,
        overrideAccess: true,
      }),
    ])

    const confirmedReqMap = new Map<number, string | null>()
    const unmatchedReqIds = new Set<number>()
    const myReqByEnquiryId = new Map<number, { id: number; status: string; initiatedBy: 'parent' | 'teacher' }>()
    for (const dr of demoReqsRes.docs as any[]) {
      const reqId = typeof dr.requirement === 'object' ? dr.requirement?.id : dr.requirement
      if (!reqId) continue
      const drTeacherId = typeof dr.teacher === 'object' ? dr.teacher?.id : dr.teacher
      if (own && Number(drTeacherId) === Number(own.id)) {
        const prev = myReqByEnquiryId.get(Number(reqId))
        if (!prev || dr.status === 'accepted' || dr.status === 'pending') {
          myReqByEnquiryId.set(Number(reqId), {
            id: Number(dr.id),
            status: String(dr.status || 'pending'),
            initiatedBy: dr.initiatedBy === 'teacher' ? 'teacher' : 'parent',
          })
        }
      }
      if (dr.bookingStatus === 'confirmed') {
        const ts = dr.confirmedAt || dr.updatedAt || null
        confirmedReqMap.set(Number(reqId), ts ? String(ts) : null)
      } else if (dr.status === 'declined' || dr.status === 'cancelled' || dr.bookingStatus === 'declined') {
        unmatchedReqIds.add(Number(reqId))
      }
    }

    type ParentPin = {
      id: number
      latitude: number
      longitude: number
      dotColor: 'green' | 'orange' | 'red'
      assignedAt: string | null
      requesterType: 'Parent' | 'Student'
      studentClass: string
      board: string
      subjects: string
      preferredTiming: string
      budgetRange: string
      locality: string
      distanceKm: number
      canRequest: boolean
      existingRequest: { id: number; status: string; initiatedBy: 'parent' | 'teacher' } | null
    }

    const parentPins: ParentPin[] = []
    for (const doc of enquiriesRes.docs as any[]) {
      const lat = Number(doc.latitude)
      const lng = Number(doc.longitude)
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue
      if (doc.enquiryStatus === 'closed' || doc.status === 'closed' || doc.status === 'rejected') continue
      const dist = haversineKm(centerLat, centerLng, lat, lng)
      if (dist <= radiusKm) {
        const isAssigned = confirmedReqMap.has(doc.id) || doc.enquiryStatus === 'allocated'
        const dotColor: 'green' | 'orange' | 'red' = isAssigned
          ? 'red'
          : unmatchedReqIds.has(doc.id)
            ? 'orange'
            : 'green'
        const assignedAt = isAssigned
          ? (confirmedReqMap.get(doc.id) ?? (doc.updatedAt ? String(doc.updatedAt) : null))
          : null
        const subjects = Array.isArray(doc.subjects)
          ? doc.subjects.map((s: any) => (typeof s === 'string' ? s : s?.subject || '')).filter(Boolean).join(', ')
          : ''
        const hasParentAccount = Boolean(typeof doc.parentUser === 'object' ? doc.parentUser?.id : doc.parentUser)
        parentPins.push({
          id: doc.id,
          latitude: roundPrivacyCoord(lat),
          longitude: roundPrivacyCoord(lng),
          dotColor,
          assignedAt,
          requesterType: doc.lookingFor === 'self' ? 'Student' : 'Parent',
          studentClass: String(doc.studentClass ?? ''),
          board: String(doc.board ?? ''),
          subjects,
          preferredTiming: String(doc.preferredTiming ?? 'Flexible'),
          budgetRange: String(doc.budgetRange ?? ''),
          locality: String(doc.locality ?? ''),
          distanceKm: dist,
          canRequest: !isAssigned && hasParentAccount,
          existingRequest: myReqByEnquiryId.get(Number(doc.id)) ?? null,
        })
      }
    }

    const nearbyTeachers: Array<{
      id: number
      name: string
      primarySubject: string | null
      experienceYears: string | null
      distanceKm: number
      latitude: number
      longitude: number
    }> = []

    for (const doc of teachersRes.docs as any[]) {
      if (own && doc.id === own.id) continue
      const lat = Number(doc.latitude)
      const lng = Number(doc.longitude)
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue
      const dist = haversineKm(centerLat, centerLng, lat, lng)
      if (dist <= radiusKm) {
        nearbyTeachers.push({
          id: doc.id,
          name: String(doc.name ?? 'Teacher').split(' ')[0] || 'Teacher',
          primarySubject: doc.primarySubject ? String(doc.primarySubject) : null,
          experienceYears: doc.experienceYears ? String(doc.experienceYears) : null,
          distanceKm: dist,
          latitude: roundPrivacyCoord(lat),
          longitude: roundPrivacyCoord(lng),
        })
      }
    }

    nearbyTeachers.sort((a, b) => a.distanceKm - b.distanceKm)

    const activeParentsCount = parentPins.length
    const nearbyTeachersCount = nearbyTeachers.length
    const demandLevel: 'Low' | 'Medium' | 'High' =
      activeParentsCount >= 8 || (activeParentsCount >= 3 && activeParentsCount > nearbyTeachersCount * 1.5)
        ? 'High'
        : activeParentsCount >= 1
          ? 'Medium'
          : 'Low'

    return Response.json({
      center: { latitude: centerLat, longitude: centerLng, locality, radiusKm },
      activeParentsCount,
      nearbyTeachersCount,
      demandLevel,
      parentPins: parentPins.slice(0, 40),
      teacherPins: nearbyTeachers.slice(0, 25).map(t => ({
        latitude: t.latitude,
        longitude: t.longitude,
        name: t.name,
      })),
      topNearbyTeachers: nearbyTeachers.slice(0, 3).map(({ id, name, primarySubject, experienceYears, distanceKm }) => ({
        id,
        name,
        primarySubject,
        experienceYears,
        distanceKm,
      })),
    })
  }
  catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load area overview.'
    return Response.json({ error: message }, { status: 500 })
  }
}
