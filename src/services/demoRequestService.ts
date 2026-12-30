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
