import { getPayload } from 'payload'
import config from '@/payload.config'
import { isStaffUser } from '@/lib/permissions'

export async function OPTIONS(): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, PATCH, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With',
    },
  })
}

function docUrl(doc: unknown): string | null {
  if (!doc || typeof doc !== 'object') return null
  const url = (doc as { url?: unknown }).url
  return typeof url === 'string' && url.trim() ? url.trim() : null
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

const ACTIVE_PAIR_STATUSES = new Set(['confirmed', 'active', 'enrolled', 'teaching'])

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

    const teacherId = Number(id)
    if (!Number.isFinite(teacherId) || teacherId <= 0) {
      return Response.json({ error: 'Invalid teacher ID.' }, { status: 400 })
    }

    const t = await (payload as any).findByID({
      collection: 'teacher-profiles',
      id: teacherId,
      depth: 1,
      overrideAccess: true,
    }).catch(() => null)

    if (!t) return Response.json({ error: 'Teacher not found.' }, { status: 404 })

    const teacherUserId = extractId(t.user)
    const [demoRes, paymentsRes] = await Promise.all([
      (payload as any).find({
        collection: 'demo-requests',
        where: teacherUserId
          ? { or: [{ teacherProfile: { equals: teacherId } }, { teacherUser: { equals: teacherUserId } }] }
          : { teacherProfile: { equals: teacherId } },
        sort: '-createdAt',
        limit: 200,
        depth: 1,
        overrideAccess: true,
      }).catch(() => ({ docs: [] })),
      teacherUserId
        ? (payload as any).find({
            collection: 'tuition-fee-payments',
            where: { teacherUser: { equals: teacherUserId } },
            sort: '-createdAt',
            limit: 200,
            depth: 0,
            overrideAccess: true,
          }).catch(() => ({ docs: [] }))
        : Promise.resolve({ docs: [] }),
    ])

    const demoDocs = Array.isArray(demoRes?.docs) ? demoRes.docs : []
    const paymentDocs = Array.isArray(paymentsRes?.docs) ? paymentsRes.docs : []

    const kyc = t.kyc && typeof t.kyc === 'object' ? t.kyc : {}
    const regFee = t.registrationFee && typeof t.registrationFee === 'object' ? t.registrationFee : {}
    const account = t.account && typeof t.account === 'object' ? t.account : {}
    const aadhaarUploaded = Boolean(kyc.aadhaarDocument)
    const qualificationUploaded = Boolean(kyc.qualificationDocument)
    const docsComplete = aadhaarUploaded && qualificationUploaded
    const rawKycStatus = String(kyc.status ?? 'pending').toLowerCase()
    const effectiveKycStatus = !docsComplete && rawKycStatus === 'verified' ? 'unverified' : rawKycStatus
    const feePaid = Boolean(t.isLiveOnMap) || regFee.status === 'paid'
    const saasOptIn = Boolean(t.saasOptIn)

    const teachingHistory = demoDocs.map((dr: any) => {
      const req = dr.studentRequirement && typeof dr.studentRequirement === 'object' ? dr.studentRequirement : null
      const parentObj = dr.parentUser && typeof dr.parentUser === 'object' ? dr.parentUser : null
      const status = String(dr.status ?? 'pending').toLowerCase()
      const isSmart = String(dr.trackingMode ?? '').toLowerCase() === 'smart' || Boolean(dr.saasOptIn)
      const fee = Number(dr.agreedMonthlyFee || req?.monthlyBudget || 0)
      return {
        id: dr.id,
        studentName: String(req?.name || parentObj?.fullName || parentObj?.name || 'Student'),
        parentPhone: String(req?.phone || parentObj?.phone || ''),
        studentClass: String(req?.studentClass || ''),
        subject: String(req?.subjects || t.primarySubject || ''),
        locality: String(req?.locality || ''),
        status,
        initiatedBy: String(dr.initiatedBy ?? 'parent'),
        isActivePair: ACTIVE_PAIR_STATUSES.has(status),
        trackingMode: isSmart ? 'smart' : 'normal',
        agreedMonthlyFee: fee,
        startedAt: fmtDateDMY(dr.classStartedAt || dr.confirmedAt || dr.createdAt),
        createdAt: fmtDateDMY(dr.createdAt),
      }
    })

    const activePairs = teachingHistory.filter((row: any) => row.isActivePair)
    const smartPairsCount = activePairs.filter((row: any) => row.trackingMode === 'smart').length
    const monthlyExpected = activePairs.reduce((sum: number, row: any) => sum + (row.agreedMonthlyFee || 0), 0)

    const releasedPayouts = paymentDocs
      .filter((p: any) => p.markedByRole === 'teacher' && p.paymentMethod !== 'online')
      .map((p: any) => ({
        id: p.id,
        amount: Number(p.amountPaid || 0),
        method: String(p.paymentMethod || 'bank'),
        receiptNumber: String(p.receiptNumber || ''),
        monthKey: String(p.monthKey || ''),
        paidAt: fmtDateDMY(p.paidAt || p.createdAt),
      }))
    const totalEarnings = releasedPayouts.reduce((sum: number, p: any) => sum + p.amount, 0)

    const registrationHistory = regFee.amount || regFee.status || regFee.transactionRef
      ? [
          {
            id: `reg-${t.id}`,
            academicYear: String(regFee.academicYear || new Date().getFullYear()),
            planType: t.planType === '1_year' ? '6 Months (₹499)' : t.planType === '6_months' ? '3 Months (₹299)' : 'Standard',
            amount: Number(regFee.amount || (t.planType === '1_year' ? 499 : t.planType === '6_months' ? 299 : 0)),
            status: String(regFee.status || (feePaid ? 'paid' : 'unpaid')),
            paidAt: fmtDateDMY(regFee.paidAt || t.createdAt),
            validUntil: fmtDateDMY(regFee.validUntil),
            transactionRef: String(regFee.transactionRef || regFee.paymentId || ''),
            method: String(regFee.paymentMethod || 'online'),
          },
        ]
      : []

    const rawReviews = Array.isArray(t.reviews) ? t.reviews : []
    const reviews = rawReviews.map((r: any, idx: number) => ({
      id: r.id || `rev-${idx}`,
      author: String(r.studentName || r.parentName || r.author || 'Parent / Student'),
      rating: Number(r.rating || 0),
      comment: String(r.comment || r.review || r.feedback || ''),
      createdAt: fmtDateDMY(r.createdAt || r.date),
    }))

    const rawPayout = t.payoutSettings && typeof t.payoutSettings === 'object' ? t.payoutSettings : {}
    const hasGps = Number.isFinite(Number(t.latitude)) && Number.isFinite(Number(t.longitude)) && (Number(t.latitude) !== 0 || Number(t.longitude) !== 0)

    return Response.json({
      success: true,
      data: {
        teacher: {
          id: t.id,
          name: String(t.name ?? '—'),
          mobile: String(t.mobile ?? ''),
          email: String(t.email ?? ''),
          gender: String(t.gender ?? ''),
          locality: String(t.locality ?? ''),
          qualification: String(t.qualification ?? ''),
          experienceYears: String(t.experienceYears ?? ''),
          primarySubject: String(t.primarySubject ?? ''),
          classLevels: String(t.classLevels ?? ''),
          boards: String(t.boards ?? ''),
          teachingSchedule: String(t.teachingSchedule ?? ''),
          hasGps,
          feePaid,
          isLiveOnMap: Boolean(t.isLiveOnMap),
          planType: t.planType ?? null,
          saasOptIn,
          saasAddonFee: saasOptIn ? (Number(t.saasAddonFee) > 0 ? Number(t.saasAddonFee) : 200) : 0,
          accountStatus: String(account.status || 'active'),
          joinedAt: fmtDateDMY(t.createdAt),
          kyc: {
            status: effectiveKycStatus,
            aadhaarUploaded,
            qualificationUploaded,
            aadhaarUrl: docUrl(kyc.aadhaarDocument),
            qualificationUrl: docUrl(kyc.qualificationDocument),
            reviewNotes: String(kyc.reviewNotes ?? ''),
          },
        },
        payoutSettings: {
          preferredMethod: String(rawPayout.preferredMethod || rawPayout.method || ''),
          accountHolderName: String(rawPayout.accountHolderName || rawPayout.bank?.accountHolderName || ''),
          bankName: String(rawPayout.bankName || rawPayout.bank?.bankName || ''),
          accountNumber: String(rawPayout.accountNumber || rawPayout.bank?.accountNumber || ''),
          ifscCode: String(rawPayout.ifscCode || rawPayout.bank?.ifscCode || ''),
          upiId: String(rawPayout.upiId || rawPayout.upi?.upiId || ''),
        },
        earnings: {
          totalEarnings,
          monthlyExpected,
          pendingPayout: Math.max(0, monthlyExpected - totalEarnings),
          activePairsCount: activePairs.length,
          smartPairsCount,
          releasedPayoutsCount: releasedPayouts.length,
        },
        registrationHistory,
        teachingHistory,
        releasedPayouts,
        feedback: {
          ratingAvg: Number(t.ratingAvg || 0),
          reviewCount: Number(t.reviewCount || reviews.length),
          reviews,
        },
      },
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load teacher details.'
    return Response.json({ error: message }, { status: 500 })
  }
}

export async function PATCH(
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

    const teacherId = Number(id)
    if (!Number.isFinite(teacherId) || teacherId <= 0) {
      return Response.json({ error: 'Invalid teacher ID.' }, { status: 400 })
    }

    const body = (await request.json().catch(() => ({}))) as {
      action?: 'activate' | 'suspend' | 'block'
    }
    const action = body.action
    if (!action || !['activate', 'suspend', 'block'].includes(action)) {
      return Response.json({ error: 'Valid action required: activate, suspend, or block.' }, { status: 400 })
    }

    const existing = await (payload as any).findByID({
      collection: 'teacher-profiles',
      id: teacherId,
      depth: 0,
      overrideAccess: true,
    }).catch(() => null)
    if (!existing) return Response.json({ error: 'Teacher not found.' }, { status: 404 })

    const nextStatus = action === 'activate' ? 'active' : action === 'suspend' ? 'suspended' : 'inactive'
    const feePaid = existing.registrationFee?.status === 'paid'
    const nextLiveOnMap = action === 'activate' ? Boolean(feePaid || existing.isLiveOnMap) : false

    await (payload as any).update({
      collection: 'teacher-profiles',
      id: teacherId,
      data: {
        account: { ...(existing.account || {}), status: nextStatus },
        isLiveOnMap: nextLiveOnMap,
      },
      overrideAccess: true,
    })

    const msgMap = {
      activate: 'Teacher account restored to active.',
      suspend: 'Teacher account suspended and hidden from parent map.',
      block: 'Teacher account blocked/deactivated and hidden from parent map.',
    }
    return Response.json({ success: true, message: msgMap[action], accountStatus: nextStatus, isLiveOnMap: nextLiveOnMap })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to update teacher account.'
    return Response.json({ error: message }, { status: 500 })
  }
}
