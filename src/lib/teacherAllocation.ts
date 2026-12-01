export const allocationStatuses = [
  'assigned',
  'accepted',
  'rejected',
  'active',
  'paused',
  'completed',
  'cancelled',
] as const
export type AllocationStatus = (typeof allocationStatuses)[number]

/** Statuses that occupy the (student, teacher, subject) slot. */
export const ACTIVE_ALLOCATION_STATUSES: readonly AllocationStatus[] = [
  'assigned',
  'accepted',
  'active',
  'paused',
]

export const VALID_ALLOCATION_TRANSITIONS: Record<AllocationStatus, readonly AllocationStatus[]> = {
  assigned: ['accepted', 'rejected', 'cancelled'],
  accepted: ['active', 'paused', 'cancelled'],
  active: ['paused', 'completed', 'cancelled'],
  paused: ['active', 'completed', 'cancelled'],
  rejected: [],
  completed: [],
  cancelled: [],
}

/** Statuses a teacher may set on their own allocation. */
export const TEACHER_SETTABLE_STATUSES: readonly AllocationStatus[] = ['accepted', 'rejected']

export function isValidAllocationStatus(v: unknown): v is AllocationStatus {
  return typeof v === 'string' && (allocationStatuses as readonly string[]).includes(v)
}

export function isActiveAllocationStatus(s: unknown): boolean {
  return (ACTIVE_ALLOCATION_STATUSES as readonly unknown[]).includes(s)
}

/** Unique key for one live allocation of a subject to a teacher for a student. */
export function buildActiveKey(studentId: number, teacherId: number, subject: string): string {
  return `${studentId}:${teacherId}:${subject.toLowerCase().replace(/\s+/g, ' ').trim()}`
}

export interface AllocationTerms {
  monthlyFee: number
  commissionPercent: number
  commissionAmount: number
  teacherPayout: number
}

const toPaise = (rupees: number) => Math.round(rupees * 100)
const toRupees = (paise: number) => paise / 100

/** Derives Wellfind's commission and the teacher's payout from fee and commission % using integer paise. */
export function computeAllocationTerms(monthlyFee: number, commissionPercent: number): AllocationTerms {
  const feePaise = toPaise(monthlyFee)
  const commissionPaise = Math.round((feePaise * commissionPercent) / 100)
  const payoutPaise = feePaise - commissionPaise
  return {
    monthlyFee: toRupees(feePaise),
    commissionPercent: Math.round(commissionPercent * 100) / 100,
    commissionAmount: toRupees(commissionPaise),
    teacherPayout: toRupees(payoutPaise),
  }
}

/** Derives Wellfind's commission and effective % from parent monthly fee and agreed teacher payout. */
export function computeAllocationTermsFromPayout(monthlyFee: number, teacherPayout: number): AllocationTerms {
  const feePaise = toPaise(monthlyFee)
  const payoutPaise = toPaise(teacherPayout)
  const commissionPaise = feePaise - payoutPaise
  const commissionPercent = feePaise > 0 ? Math.round((commissionPaise / feePaise) * 10000) / 100 : 0
  return {
    monthlyFee: toRupees(feePaise),
    commissionPercent,
    commissionAmount: toRupees(commissionPaise),
    teacherPayout: toRupees(payoutPaise),
  }
}
