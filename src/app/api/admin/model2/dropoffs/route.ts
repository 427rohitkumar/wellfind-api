import { getPayload } from 'payload'
import config from '@/payload.config'
import { extractRoles } from '@/lib/auth'
import { isStaffUser } from '@/lib/permissions'
import { phoneLookupKey } from '@/lib/phoneOtp'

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

function classifyTeacher(profile: any) {
  if (!profile) {
    return {
      stepKey: '1_auth_only',
      stepNumber: 1,
      totalSteps: 6,
      stuckLabel: 'Auth Only (Profile Not Started)',
      missing: 'Personal Info, Academic, Fees, Location, KYC, Plan',
    }
  }
  if (!profile.name || !profile.qualification) {
    return {
      stepKey: '1_personal',
      stepNumber: 1,
      totalSteps: 6,
      stuckLabel: 'Step 1: Personal Info Incomplete',
      missing: 'Name or Qualification',
    }
  }
  if (!profile.primarySubject || !profile.classLevels) {
    return {
      stepKey: '2_academic',
      stepNumber: 2,
      totalSteps: 6,
      stuckLabel: 'Step 2: Academic Info Incomplete',
      missing: 'Subjects or Class Levels',
    }
  }
  const hasMatrix = Array.isArray(profile.classFeeMatrix) && profile.classFeeMatrix.length > 0
  if (!hasMatrix && !profile.expectedMonthlyFee) {
    return {
      stepKey: '3_fees',
      stepNumber: 3,
      totalSteps: 6,
      stuckLabel: 'Step 3: Fees & Timing Incomplete',
      missing: 'Monthly Fee Matrix',
    }
  }
  if (!profile.locality || profile.latitude == null || profile.longitude == null) {
    return {
      stepKey: '4_location',
      stepNumber: 4,
      totalSteps: 6,
      stuckLabel: 'Step 4: Location Pin Missing',
      missing: 'Locality / GPS Coordinates',
    }
  }
  const regFeePaid = Boolean(profile.isLiveOnMap) || profile.registrationFee?.status === 'paid'
  if (!regFeePaid) {
    return {
      stepKey: '5_plan_payment',
      stepNumber: 5,
      totalSteps: 6,
      stuckLabel: 'Step 5: Registration Fee Pending',
      missing: '₹299 / ₹499 Registration Plan',
    }
  }
  const kyc = profile.kyc && typeof profile.kyc === 'object' ? profile.kyc : {}
  if (!kyc.aadhaarDocument || !kyc.qualificationDocument) {
    return {
      stepKey: '6_kyc_docs',
      stepNumber: 6,
      totalSteps: 6,
      stuckLabel: 'Step 6: KYC Docs Pending (Live · Unverified)',
      missing: !kyc.aadhaarDocument && !kyc.qualificationDocument
        ? 'Aadhaar & Qualification Docs (required for Verified badge)'
        : !kyc.aadhaarDocument
          ? 'Aadhaar Document (required for Verified badge)'
          : 'Qualification Document (required for Verified badge)',
    }
  }
  return {
    stepKey: 'completed',
    stepNumber: 6,
    totalSteps: 6,
    stuckLabel: 'Completed & Live',
    missing: '',
  }
}

function classifyLearner(enquiry: any) {
  if (!enquiry) {
    return {
      stepKey: '1_auth_only',
      stepNumber: 1,
      totalSteps: 4,
      stuckLabel: 'Auth Only (Form Not Started)',
      missing: 'Class, Subjects, Budget, Location',
    }
  }
  const hasSubjects = Array.isArray(enquiry.subjects) && enquiry.subjects.length > 0
  if (!enquiry.studentClass || !hasSubjects) {
    return {
      stepKey: '2_class_subjects',
      stepNumber: 2,
      totalSteps: 4,
      stuckLabel: 'Step 2: Class & Subjects Incomplete',
      missing: !enquiry.studentClass ? 'Class' : 'Subjects',
    }
  }
  if (!enquiry.budgetRange) {
    return {
      stepKey: '3_preferences',
      stepNumber: 3,
      totalSteps: 4,
      stuckLabel: 'Step 3: Budget / Preferences Missing',
      missing: 'Monthly Budget Range',
    }
  }
  if (!enquiry.locality || enquiry.latitude == null || enquiry.longitude == null) {
    return {
      stepKey: '4_location',
      stepNumber: 4,
      totalSteps: 4,
      stuckLabel: 'Step 4: Location Pin Missing',
      missing: 'Locality / GPS Pin',
    }
  }
  return {
    stepKey: 'completed',
    stepNumber: 4,
    totalSteps: 4,
    stuckLabel: 'Completed',
    missing: '',
  }
}

const MAX_FETCH_PAGES = 10
const BATCH_SIZE = 500

async function fetchAllDocs(
  payload: any,
  collection: string,
  sort?: string,
): Promise<{ docs: any[]; truncated: boolean }> {
  const docs: any[] = []
  let page = 1
  let truncated = false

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
    if (page === MAX_FETCH_PAGES) {
      truncated = true
      break
    }
    page += 1
  }

  return { docs, truncated }
}

export async function GET(request: Request): Promise<Response> {
  try {
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    if (!user) return Response.json({ error: 'Authentication required.' }, { status: 401 })
    if (!isStaffUser(user)) {
      return Response.json({ error: 'Admin access required.' }, { status: 403 })
    }

    const url = new URL(request.url)
    const roleParam = (url.searchParams.get('role') || 'all').toLowerCase()
    const stepParam = (url.searchParams.get('step') || 'all').trim()
    const searchParam = (url.searchParams.get('search') || '').trim().toLowerCase()
    const page = Math.max(1, Number.parseInt(url.searchParams.get('page') || '1', 10) || 1)
    const limit = Math.min(100, Math.max(1, Number.parseInt(url.searchParams.get('limit') || '30', 10) || 30))

    const [usersRes, profilesRes, enquiriesRes] = await Promise.all([
      fetchAllDocs(payload, 'users', '-createdAt'),
      fetchAllDocs(payload, 'teacher-profiles'),
      fetchAllDocs(payload, 'student-enquiries'),
    ])

    const profileByUserId = new Map<number, any>()
    const profileByPhone = new Map<string, any>()
    for (const p of profilesRes.docs) {
      const uid = typeof p.user === 'object' ? p.user?.id : p.user
      if (uid) profileByUserId.set(Number(uid), p)
      const tail = phoneLookupKey(String(p.mobile ?? ''))
      if (tail.length === 10) profileByPhone.set(tail, p)
    }

    const enquiryByUserId = new Map<number, any>()
    const enquiryByPhone = new Map<string, any>()
    for (const e of enquiriesRes.docs) {
      const uid = typeof e.user === 'object' ? e.user?.id : e.user
      if (uid) enquiryByUserId.set(Number(uid), e)
      const tail = phoneLookupKey(String(e.phoneNumber ?? ''))
      if (tail.length === 10) enquiryByPhone.set(tail, e)
    }

    const teacherDropoffs: any[] = []
    const learnerDropoffs: any[] = []
    const teacherFunnel: Record<string, number> = {}
    const learnerFunnel: Record<string, number> = {}

    for (const u of usersRes.docs) {
      const roles = extractRoles(u.roles, u.role)
      if (isStaffUser(u)) continue

      const tail = phoneLookupKey(String(u.phone ?? ''))
      const name = String(u.fullName ?? u.email ?? u.phone ?? 'User')
      const phone = String(u.phone ?? '')
      const email = String(u.email ?? '')

      if (roles.includes('teacher')) {
        const profile = profileByUserId.get(Number(u.id)) || (tail.length === 10 ? profileByPhone.get(tail) : null)
        const stage = classifyTeacher(profile)
        teacherFunnel[stage.stepKey] = (teacherFunnel[stage.stepKey] || 0) + 1
        if (stage.stepKey !== 'completed') {
          teacherDropoffs.push({
            id: u.id,
            uid: `teacher-${u.id}`,
            kind: 'teacher',
            roleLabel: 'Teacher',
            profileId: profile?.id ?? null,
            name: String(profile?.name || name),
            phone: String(profile?.mobile || phone),
            email,
            locality: String(profile?.locality ?? ''),
            ...stage,
            createdAt: u.createdAt ?? null,
          })
        }
      } else if (roles.includes('student')) {
        const enq = enquiryByUserId.get(Number(u.id)) || (tail.length === 10 ? enquiryByPhone.get(tail) : null)
        const stage = classifyLearner(enq)
        learnerFunnel[stage.stepKey] = (learnerFunnel[stage.stepKey] || 0) + 1
        if (stage.stepKey !== 'completed') {
          learnerDropoffs.push({
            id: u.id,
            uid: `learner-${u.id}`,
            kind: 'learner',
            roleLabel: enq ? (enq.lookingFor === 'self' ? 'Student' : 'Parent') : 'Parent / Student',
            enquiryId: enq?.id ?? null,
            name: String(enq?.name || name),
            phone: String(enq?.phoneNumber || phone),
            email,
            locality: String(enq?.locality ?? ''),
            ...stage,
            createdAt: u.createdAt ?? null,
          })
        }
      }
    }

    let pool: any[] = []
    if (roleParam === 'teachers') {
      pool = teacherDropoffs
    } else if (roleParam === 'learners') {
      pool = learnerDropoffs
    } else {
      pool = [...teacherDropoffs, ...learnerDropoffs].sort((a, b) => {
        const ta = a.createdAt ? Date.parse(a.createdAt) : 0
        const tb = b.createdAt ? Date.parse(b.createdAt) : 0
        return tb - ta
      })
    }

    if (stepParam && stepParam !== 'all') {
      pool = pool.filter((item) => item.stepKey === stepParam)
    }

    if (searchParam) {
      pool = pool.filter((item) =>
        item.name.toLowerCase().includes(searchParam)
        || (item.phone || '').toLowerCase().includes(searchParam)
        || (item.stuckLabel || '').toLowerCase().includes(searchParam)
        || (item.locality || '').toLowerCase().includes(searchParam),
      )
    }

    const total = pool.length
    const totalPages = Math.max(1, Math.ceil(total / limit))
    const safePage = Math.min(page, totalPages)
    const start = (safePage - 1) * limit
    const items = pool.slice(start, start + limit)

    return Response.json({
      success: true,
      data: {
        stats: {
          totalStuck: teacherDropoffs.length + learnerDropoffs.length,
          teachersStuck: teacherDropoffs.length,
          learnersStuck: learnerDropoffs.length,
          teacherAuthOnly: teacherFunnel['1_auth_only'] || 0,
          teacherPlanPending: teacherFunnel['5_plan_payment'] || 0,
          teacherKycPending: teacherFunnel['6_kyc_docs'] || 0,
          truncated: usersRes.truncated || profilesRes.truncated || enquiriesRes.truncated,
        },
        teacherFunnel,
        learnerFunnel,
        items,
        pagination: {
          page: safePage,
          limit,
          total,
          totalPages,
          hasMore: start + items.length < total,
        },
      },
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load onboarding drop-offs.'
    return Response.json({ error: message }, { status: 500 })
  }
}
