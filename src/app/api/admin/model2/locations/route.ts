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

const MAX_FETCH_PAGES = 10
const BATCH_SIZE = 500

async function fetchAllDocs(payload: any, collection: string, sort?: string): Promise<any[]> {
  const docs: any[] = []
  let page = 1
  while (page <= MAX_FETCH_PAGES) {
    const res = await payload.find({
      collection,
      ...(sort ? { sort } : {}),
      limit: BATCH_SIZE,
      page,
      depth: 0,
      overrideAccess: true,
    })
    const batch = Array.isArray(res?.docs) ? res.docs : []
    docs.push(...batch)
    if (!res?.hasNextPage) break
    page += 1
  }
  return docs
}

function normalizeGender(raw: unknown): string {
  const v = String(raw || '').trim().toLowerCase()
  if (['male', 'm', 'boy', 'man'].includes(v)) return 'male'
  if (['female', 'f', 'girl', 'woman'].includes(v)) return 'female'
  return 'unknown'
}

function parseList(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x || '').trim()).filter(Boolean)
  }
  if (typeof raw === 'string' && raw.trim()) {
    return raw
      .split(/[,;|]+/)
      .map((s) => s.trim())
      .filter(Boolean)
  }
  return []
}

function parseExpYears(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw
  const m = String(raw || '').match(/(\d+(\.\d+)?)/)
  return m ? Number(m[1]) : 0
}

function isValidCoord(lat: unknown, lng: unknown): boolean {
  const la = Number(lat)
  const ln = Number(lng)
  return Number.isFinite(la) && Number.isFinite(ln) && la >= -90 && la <= 90 && ln >= -180 && ln <= 180 && !(la === 0 && ln === 0)
}

function pickPlanMode(modes: Set<string>): 'smart' | 'base' | 'none' {
  if (modes.has('smart')) return 'smart'
  if (modes.has('base')) return 'base'
  return 'none'
}

export async function GET(request: Request): Promise<Response> {
  try {
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    if (!user) return Response.json({ error: 'Authentication required.' }, { status: 401 })
    if (!isStaffUser(user)) {
      return Response.json({ error: 'Admin access required.' }, { status: 403 })
    }

    const [teachers, enquiries, demos] = await Promise.all([
      fetchAllDocs(payload, 'teacher-profiles', '-createdAt').catch(() => []),
      fetchAllDocs(payload, 'student-enquiries', '-createdAt').catch(() => []),
      fetchAllDocs(payload, 'demo-requests', '-createdAt').catch(() => []),
    ])

    const teacherModes = new Map<number, Set<string>>()
    const enquiryModes = new Map<number, Set<string>>()
    const teacherActivePair = new Set<number>()
    const enquiryActivePair = new Set<number>()

    for (const d of demos) {
      if (d.bookingStatus !== 'confirmed') continue
      const isSmart = String(d.trackingMode ?? '').toLowerCase() === 'smart' || Boolean(d.saasOptIn)
      const mode = isSmart ? 'smart' : 'base'
      const tid = Number(typeof d.teacher === 'object' ? d.teacher?.id : d.teacher)
      const eid = Number(typeof d.requirement === 'object' ? d.requirement?.id : d.requirement)
      if (tid) {
        if (!teacherModes.has(tid)) teacherModes.set(tid, new Set())
        teacherModes.get(tid)!.add(mode)
        teacherActivePair.add(tid)
      }
      if (eid) {
        if (!enquiryModes.has(eid)) enquiryModes.set(eid, new Set())
        enquiryModes.get(eid)!.add(mode)
        enquiryActivePair.add(eid)
      }
    }

    const points: any[] = []
    const unpinnedCounts = { teachers: 0, parents: 0, students: 0 }
    const localitySet = new Set<string>()
    const classSet = new Set<string>()
    const boardSet = new Set<string>()

    // 1. Teachers (T)
    for (const t of teachers) {
      const hasCoords = isValidCoord(t.latitude, t.longitude)
      if (!hasCoords) {
        unpinnedCounts.teachers += 1
        continue
      }
      const tid = Number(t.id)
      const locality = String(t.locality || 'Unknown Area').trim()
      const classes = parseList(t.classLevels)
      const boards = parseList(t.boards || t.board)
      const accountStatus = String(t.account?.status || 'active').toLowerCase()
      const active = Boolean(t.isLiveOnMap) && accountStatus !== 'suspended' && accountStatus !== 'inactive'
      const planMode = pickPlanMode(teacherModes.get(tid) || new Set())
      const kyc = t.kyc && typeof t.kyc === 'object' ? t.kyc : {}
      const docsPresent = Boolean(kyc.aadhaarDocument && kyc.qualificationDocument)
      const kycVerified = docsPresent && kyc.status === 'verified'

      localitySet.add(locality)
      classes.forEach((c) => classSet.add(c))
      boards.forEach((b) => boardSet.add(b))

      points.push({
        uid: `T-${t.id}`,
        id: t.id,
        kind: 'T',
        roleLabel: 'Teacher',
        name: String(t.name || 'Teacher'),
        phone: String(t.mobile || ''),
        locality,
        lat: Number(t.latitude),
        lng: Number(t.longitude),
        active,
        paired: teacherActivePair.has(tid),
        planMode,
        gender: normalizeGender(t.gender),
        experienceYears: parseExpYears(t.experienceYears ?? t.experience),
        primarySubject: String(t.primarySubject || ''),
        classes,
        boards,
        kycVerified,
        detailPath: `/admin/teachers/${t.id}`,
      })
    }

    // 2. Parents (P) & Students (S)
    for (const e of enquiries) {
      const isStudentSelf = String(e.lookingFor || '').toLowerCase() === 'self'
      const kind = isStudentSelf ? 'S' : 'P'
      const hasCoords = isValidCoord(e.latitude, e.longitude)
      if (!hasCoords) {
        if (isStudentSelf) unpinnedCounts.students += 1
        else unpinnedCounts.parents += 1
        continue
      }
      const eid = Number(e.id)
      const locality = String(e.locality || 'Unknown Area').trim()
      const studentClass = String(e.studentClass || '').trim()
      const board = String(e.board || '').trim()
      const subjects = parseList(e.subjects)
      const planMode = pickPlanMode(enquiryModes.get(eid) || new Set())
      const active = enquiryActivePair.has(eid) || Boolean(e.latitude != null && e.longitude != null && studentClass)

      localitySet.add(locality)
      if (studentClass) classSet.add(studentClass)
      if (board) boardSet.add(board)

      points.push({
        uid: `${kind}-${e.id}`,
        id: e.id,
        kind,
        roleLabel: isStudentSelf ? 'Student' : 'Parent',
        name: String(e.name || (isStudentSelf ? 'Student' : 'Parent')),
        phone: String(e.phoneNumber || ''),
        locality,
        lat: Number(e.latitude),
        lng: Number(e.longitude),
        active,
        paired: enquiryActivePair.has(eid),
        planMode,
        gender: normalizeGender(e.gender || e.studentGender),
        experienceYears: 0,
        primarySubject: subjects.join(', '),
        classes: studentClass ? [studentClass] : [],
        boards: board ? [board] : [],
        budgetRange: String(e.budgetRange || ''),
        detailPath: `/admin/students/${e.id}`,
      })
    }

    return Response.json({
      success: true,
      data: {
        center: { lat: 25.5941, lng: 85.1376, label: 'Patna, Bihar' },
        points,
        unpinnedCounts,
        filterOptions: {
          localities: Array.from(localitySet).sort((a, b) => a.localeCompare(b)),
          classes: Array.from(classSet).sort((a, b) => a.localeCompare(b)),
          boards: Array.from(boardSet).sort((a, b) => a.localeCompare(b)),
        },
      },
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load location map data.'
    return Response.json({ error: message }, { status: 500 })
  }
}
