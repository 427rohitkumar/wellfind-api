import { getPayload } from 'payload'
import config from '@/payload.config'
import {
  buildRankedLeaderboard,
  computeStreakDays,
  haversineKm,
  isSameNormalizedText,
  toInitials,
  type LeaderboardCandidate,
} from '@/lib/leaderboard'
import { verifyDemoRequestAccess } from '@/services/smartTrackingService'

const NEARBY_RADIUS_KM = 10
const SCORE_WINDOW_DAYS = 30
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000

function getTodayIST(): string {
  return new Date(Date.now() + IST_OFFSET_MS).toISOString().slice(0, 10)
}

function getCutoffIsoDate(daysAgo: number): string {
  return new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10)
}

function peerIsInSameArea(
  meReq: any,
  peerReq: any,
): boolean {
  const meHasCoords = typeof meReq?.latitude === 'number' && typeof meReq?.longitude === 'number'
  const peerHasCoords = typeof peerReq?.latitude === 'number' && typeof peerReq?.longitude === 'number'

  if (meHasCoords && peerHasCoords) {
    return haversineKm(meReq.latitude, meReq.longitude, peerReq.latitude, peerReq.longitude) <= NEARBY_RADIUS_KM
  }
  if (meReq?.locality && peerReq?.locality) {
    return isSameNormalizedText(meReq.locality, peerReq.locality)
  }
  // If neither coordinates nor locality exist, include within the same board+class cohort
  return !meHasCoords && !meReq?.locality
}

export async function GET(
  request: Request,
  context: { params: Promise<{ demoRequestId: string }> },
): Promise<Response> {
  try {
    const { demoRequestId } = await context.params
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    const access = await verifyDemoRequestAccess(payload, demoRequestId, user)
    if (!access.ok) return Response.json({ error: access.error }, { status: access.status })

    const { demoRequest, role, requirement } = access.data
    const drId = Number(demoRequest.id)
    const url = new URL(request.url)
    const metric: 'score' | 'streak' = url.searchParams.get('metric') === 'streak' ? 'streak' : 'score'
    const optedIn = Boolean(demoRequest.leaderboardOptIn)
    const board = String(requirement?.board || '').trim()
    const studentClass = String(requirement?.studentClass || '').trim()
    const todayKey = getTodayIST()
    const scoreSince = getCutoffIsoDate(SCORE_WINDOW_DAYS)

    // Load opted-in peers (plus current demoRequest to compute own metric accurately)
    const peerRes = await (payload as any).find({
      collection: 'demo-requests',
      where: {
        and: [
          { bookingStatus: { equals: 'confirmed' } },
          {
            or: [
              { leaderboardOptIn: { equals: true } },
              { id: { equals: drId } },
            ],
          },
        ],
      },
      limit: 500,
      depth: 1,
      overrideAccess: true,
    })

    const matchedPeers = (peerRes.docs || []).filter((doc: any) => {
      if (Number(doc.id) === drId) return true
      if (!doc.leaderboardOptIn) return false
      const peerReq = typeof doc.requirement === 'object' && doc.requirement ? doc.requirement : null
      if (!peerReq) return false
      if (!isSameNormalizedText(board, peerReq.board)) return false
      if (!isSameNormalizedText(studentClass, peerReq.studentClass)) return false
      return peerIsInSameArea(requirement, peerReq)
    })

    const peerIds = matchedPeers.map((d: any) => Number(d.id))
    const valueByDrId = new Map<number, number>()

    if (peerIds.length > 0 && metric === 'score') {
      const testsRes = await (payload as any).find({
        collection: 'tuition-tests',
        where: {
          and: [
            { demoRequest: { in: peerIds } },
            { testDate: { greater_than_equal: scoreSince } },
          ],
        },
        limit: 2000,
        depth: 0,
        overrideAccess: true,
      })
      const agg = new Map<number, { sum: number; count: number }>()
      for (const t of testsRes.docs || []) {
        const id = typeof t.demoRequest === 'object' ? Number(t.demoRequest?.id) : Number(t.demoRequest)
        if (!Number.isFinite(id)) continue
        const pct = Number(t.percentage)
        if (!Number.isFinite(pct)) continue
        const cur = agg.get(id) || { sum: 0, count: 0 }
        agg.set(id, { sum: cur.sum + pct, count: cur.count + 1 })
      }
      for (const [id, v] of agg.entries()) {
        valueByDrId.set(id, v.count > 0 ? Math.round(v.sum / v.count) : 0)
      }
    } else if (peerIds.length > 0 && metric === 'streak') {
      const sessionsRes = await (payload as any).find({
        collection: 'tuition-daily-sessions',
        where: {
          and: [
            { demoRequest: { in: peerIds } },
            { status: { equals: 'completed' } },
          ],
        },
        limit: 3000,
        depth: 0,
        overrideAccess: true,
      })
      const datesMap = new Map<number, string[]>()
      for (const s of sessionsRes.docs || []) {
        const id = typeof s.demoRequest === 'object' ? Number(s.demoRequest?.id) : Number(s.demoRequest)
        if (!Number.isFinite(id) || !s.sessionDate) continue
        const list = datesMap.get(id) || []
        list.push(String(s.sessionDate))
        datesMap.set(id, list)
      }
      for (const [id, dates] of datesMap.entries()) {
        valueByDrId.set(id, computeStreakDays(dates, todayKey))
      }
    }

    // Strict PII stripping: ONLY initials + numeric score/streak + rank + isCurrentStudent
    const candidates: LeaderboardCandidate[] = []
    let myInitials = 'S.'
    for (const doc of matchedPeers) {
      const id = Number(doc.id)
      const isMe = id === drId
      const peerReq = typeof doc.requirement === 'object' && doc.requirement ? doc.requirement : null
      const pUser = typeof doc.parentUser === 'object' && doc.parentUser ? doc.parentUser : null
      const initials = toInitials(peerReq?.name || pUser?.fullName || pUser?.name)
      if (isMe) myInitials = initials
      if (isMe && !optedIn) continue
      candidates.push({
        demoRequestId: id,
        initials,
        value: valueByDrId.get(id) ?? 0,
        isCurrentStudent: isMe,
      })
    }

    const ranked = buildRankedLeaderboard(
      candidates,
      { initials: myInitials, value: valueByDrId.get(drId) ?? 0, optedIn },
      10,
    )

    const peerGroupLabel = [board || 'All Boards', studentClass || 'All Classes', 'Nearby Area'].join(' · ')

    return Response.json({
      metric,
      optedIn,
      canToggle: role === 'parent' || role === 'admin',
      peerGroupLabel,
      totalParticipants: ranked.totalParticipants,
      entries: ranked.entries,
      myEntry: ranked.myEntry,
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load area leaderboard.'
    return Response.json({ error: message }, { status: 500 })
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ demoRequestId: string }> },
): Promise<Response> {
  try {
    const { demoRequestId } = await context.params
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    const access = await verifyDemoRequestAccess(payload, demoRequestId, user)
    if (!access.ok) return Response.json({ error: access.error }, { status: access.status })

    const { demoRequest, role } = access.data
    if (role !== 'parent' && role !== 'admin') {
      return Response.json(
        { error: 'Only the parent or student can change Area Leaderboard visibility.' },
        { status: 403 },
      )
    }

    const body = await request.json().catch(() => ({}))
    const optIn = Boolean(body.optIn)

    await (payload as any).update({
      collection: 'demo-requests',
      id: Number(demoRequest.id),
      data: { leaderboardOptIn: optIn },
      overrideAccess: true,
    })

    return Response.json({
      message: optIn ? 'You joined the Area Leaderboard (initials only).' : 'You opted out of the Area Leaderboard.',
      optedIn: optIn,
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to update leaderboard setting.'
    return Response.json({ error: message }, { status: 400 })
  }
}
