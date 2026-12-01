/**
 * Decimal-safe monetary helpers operating in integer paise (1 INR = 100 paise).
 * All accounting calculations must go through paise integers to avoid IEEE-754 drift.
 */

export function toPaise(rupees: number | string | null | undefined): number {
  const n = typeof rupees === 'string' ? Number(rupees) : rupees
  if (typeof n !== 'number' || !Number.isFinite(n)) return 0
  return Math.round(n * 100)
}

export function toRupees(paise: number | null | undefined): number {
  if (typeof paise !== 'number' || !Number.isFinite(paise)) return 0
  return Math.round(paise) / 100
}

export function percentOfPaise(amountPaise: number, percent: number): number {
  if (!Number.isFinite(amountPaise) || !Number.isFinite(percent)) return 0
  return Math.round((amountPaise * percent) / 100)
}

export function calcCommissionFromFeeAndPayout(parentFeePaise: number, teacherPayoutPaise: number) {
  const fee = Math.round(parentFeePaise)
  const payout = Math.round(teacherPayoutPaise)
  const commission = fee - payout
  const commissionPercent = fee > 0 ? Math.round((commission / fee) * 10000) / 100 : 0
  return {
    parentFeePaise: fee,
    teacherPayoutPaise: payout,
    commissionPaise: commission,
    commissionPercent,
  }
}

export function calcSplitFromFeeAndPercent(parentFeePaise: number, commissionPercent: number) {
  const fee = Math.round(parentFeePaise)
  const commission = Math.round((fee * commissionPercent) / 100)
  const payout = fee - commission
  return {
    parentFeePaise: fee,
    teacherPayoutPaise: payout,
    commissionPaise: commission,
    commissionPercent: fee > 0 ? Math.round((commission / fee) * 10000) / 100 : 0,
  }
}

export function calcPctChange(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null
  return Math.round(((current - previous) / Math.abs(previous)) * 10000) / 100
}

export function formatInr(paise: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(toRupees(paise))
}
