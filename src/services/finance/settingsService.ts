import type { Payload } from 'payload'
import type { AuthUserRecord } from '@/lib/api'
import { DEFAULT_EXPENSE_CATEGORIES } from '@/globals/FinancialSettings'
import { ServiceError } from '@/services/studentService'

export interface FinancialSettingsData {
  minCommissionPercent: number
  maxCommissionPercent: number
  defaultCommissionPercent: number
  allowCommissionOverride: boolean
  physicalAssessmentFee: number
  onlineAssessmentFee: number
  physicalTesterSharePercent: number
  onlineTesterSharePercent: number
  currency: string
  currencySymbol: string
  timezone: string
  financialYearStartMonth: number
  defaultReportingPeriod: string
  paymentCollectionMode: 'platform' | 'direct_to_teacher' | 'hybrid'
  revenueRecognitionPolicy: 'accrual_on_active' | 'cash_on_collection'
  prorationPolicy: 'anniversary_date' | 'calendar_days' | 'exact_30_days' | 'calendar_full_carryforward' | 'no_proration'
  payoutConfig: {
    defaultPayoutMethod: 'upi' | 'bank_transfer' | 'razorpay'
    payoutDayOfMonth: number
    autoGenerateMonthlyRecords: boolean
  }
  customExpenseCategories: { category: string; subcategories: string[] }[]
  futureRevenueSources: {
    onlineCoursesEnabled: boolean
    educationalContentEnabled: boolean
    googleAdsenseEnabled: boolean
    futureAcademicServicesEnabled: boolean
  }
}

export const DEFAULT_FINANCIAL_SETTINGS: FinancialSettingsData = {
  minCommissionPercent: 5,
  maxCommissionPercent: 25,
  defaultCommissionPercent: 15,
  allowCommissionOverride: true,
  physicalAssessmentFee: 99,
  onlineAssessmentFee: 49,
  physicalTesterSharePercent: 50,
  onlineTesterSharePercent: 20,
  currency: 'INR',
  currencySymbol: '₹',
  timezone: 'Asia/Kolkata',
  financialYearStartMonth: 4,
  defaultReportingPeriod: 'this_month',
  paymentCollectionMode: 'hybrid',
  revenueRecognitionPolicy: 'accrual_on_active',
  prorationPolicy: 'anniversary_date',
  payoutConfig: {
    defaultPayoutMethod: 'upi',
    payoutDayOfMonth: 5,
    autoGenerateMonthlyRecords: true,
  },
  customExpenseCategories: DEFAULT_EXPENSE_CATEGORIES.map((c) => ({
    category: c.category,
    subcategories: [...c.subcategories],
  })),
  futureRevenueSources: {
    onlineCoursesEnabled: false,
    educationalContentEnabled: false,
    googleAdsenseEnabled: false,
    futureAcademicServicesEnabled: false,
  },
}

export async function getFinancialSettings(payload: Payload): Promise<FinancialSettingsData> {
  const doc = (await (payload as any)
    .findGlobal({ slug: 'financial-settings', depth: 0, overrideAccess: true })
    .catch(() => null)) as Record<string, any> | null

  if (!doc) return DEFAULT_FINANCIAL_SETTINGS
  return {
    minCommissionPercent: Number(doc.minCommissionPercent ?? 5),
    maxCommissionPercent: Number(doc.maxCommissionPercent ?? 25),
    defaultCommissionPercent: Number(doc.defaultCommissionPercent ?? 15),
    allowCommissionOverride: doc.allowCommissionOverride ?? true,
    physicalAssessmentFee: Number(doc.physicalAssessmentFee ?? 99),
    onlineAssessmentFee: Number(doc.onlineAssessmentFee ?? 49),
    physicalTesterSharePercent: Number(doc.physicalTesterSharePercent ?? 80),
    onlineTesterSharePercent: Number(doc.onlineTesterSharePercent ?? 20),
    currency: String(doc.currency || 'INR'),
    currencySymbol: String(doc.currencySymbol || '₹'),
    timezone: String(doc.timezone || 'Asia/Kolkata'),
    financialYearStartMonth: Number(doc.financialYearStartMonth ?? 4),
    defaultReportingPeriod: String(doc.defaultReportingPeriod || 'this_month'),
    paymentCollectionMode: (doc.paymentCollectionMode || 'hybrid') as FinancialSettingsData['paymentCollectionMode'],
    revenueRecognitionPolicy: (doc.revenueRecognitionPolicy || 'accrual_on_active') as FinancialSettingsData['revenueRecognitionPolicy'],
    prorationPolicy: (doc.prorationPolicy || 'calendar_days') as FinancialSettingsData['prorationPolicy'],
    payoutConfig: {
      defaultPayoutMethod: doc.payoutConfig?.defaultPayoutMethod || 'upi',
      payoutDayOfMonth: Number(doc.payoutConfig?.payoutDayOfMonth ?? 5),
      autoGenerateMonthlyRecords: doc.payoutConfig?.autoGenerateMonthlyRecords ?? true,
    },
    customExpenseCategories: Array.isArray(doc.customExpenseCategories) && doc.customExpenseCategories.length > 0
      ? doc.customExpenseCategories
      : DEFAULT_FINANCIAL_SETTINGS.customExpenseCategories,
    futureRevenueSources: {
      onlineCoursesEnabled: Boolean(doc.futureRevenueSources?.onlineCoursesEnabled),
      educationalContentEnabled: Boolean(doc.futureRevenueSources?.educationalContentEnabled),
      googleAdsenseEnabled: Boolean(doc.futureRevenueSources?.googleAdsenseEnabled),
      futureAcademicServicesEnabled: Boolean(doc.futureRevenueSources?.futureAcademicServicesEnabled),
    },
  }
}

export async function writeFinancialAuditLog(
  payload: Payload,
  entry: {
    action: string
    entityType: string
    entityId?: string | number | null
    actorId?: number | null
    reason?: string
    before?: unknown
    after?: unknown
  },
  req?: any,
) {
  await (payload as any).create({
    collection: 'financial-audit-logs',
    data: {
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId != null ? String(entry.entityId) : undefined,
      actor: entry.actorId ?? undefined,
      reason: entry.reason?.slice(0, 2000),
      before: entry.before ?? undefined,
      after: entry.after ?? undefined,
      occurredAt: new Date().toISOString(),
    },
    overrideAccess: true,
    ...(req ? { req } : {}),
  })
}

export async function updateFinancialSettings(
  payload: Payload,
  admin: AuthUserRecord,
  body: Record<string, unknown>,
): Promise<FinancialSettingsData> {
  const before = await getFinancialSettings(payload)
  const num = (v: unknown, fallback: number, min: number, max: number, field: string) => {
    if (v === undefined) return fallback
    const n = Number(v)
    if (!Number.isFinite(n) || n < min || n > max) {
      throw new ServiceError(`${field} must be between ${min} and ${max}.`, 400, [{ field, message: `Invalid ${field}` }])
    }
    return n
  }

  const minPct = num(body.minCommissionPercent, before.minCommissionPercent, 0, 100, 'minCommissionPercent')
  const maxPct = num(body.maxCommissionPercent, before.maxCommissionPercent, 0, 100, 'maxCommissionPercent')
  if (minPct > maxPct) {
    throw new ServiceError('minCommissionPercent cannot exceed maxCommissionPercent.', 400)
  }
  const defPct = num(body.defaultCommissionPercent, before.defaultCommissionPercent, minPct, maxPct, 'defaultCommissionPercent')

  const nextData: Record<string, unknown> = {
    minCommissionPercent: minPct,
    maxCommissionPercent: maxPct,
    defaultCommissionPercent: defPct,
    allowCommissionOverride: typeof body.allowCommissionOverride === 'boolean' ? body.allowCommissionOverride : before.allowCommissionOverride,
    physicalAssessmentFee: num(body.physicalAssessmentFee, before.physicalAssessmentFee, 0, 100000, 'physicalAssessmentFee'),
    onlineAssessmentFee: num(body.onlineAssessmentFee, before.onlineAssessmentFee, 0, 100000, 'onlineAssessmentFee'),
    physicalTesterSharePercent: num(body.physicalTesterSharePercent, before.physicalTesterSharePercent, 0, 100, 'physicalTesterSharePercent'),
    onlineTesterSharePercent: num(body.onlineTesterSharePercent, before.onlineTesterSharePercent, 0, 100, 'onlineTesterSharePercent'),
    currency: typeof body.currency === 'string' && body.currency.trim() ? body.currency.trim().slice(0, 10) : before.currency,
    currencySymbol: typeof body.currencySymbol === 'string' && body.currencySymbol.trim() ? body.currencySymbol.trim().slice(0, 5) : before.currencySymbol,
    timezone: typeof body.timezone === 'string' && body.timezone.trim() ? body.timezone.trim().slice(0, 60) : before.timezone,
    financialYearStartMonth: num(body.financialYearStartMonth, before.financialYearStartMonth, 1, 12, 'financialYearStartMonth'),
    defaultReportingPeriod: typeof body.defaultReportingPeriod === 'string' ? body.defaultReportingPeriod : before.defaultReportingPeriod,
    paymentCollectionMode: typeof body.paymentCollectionMode === 'string' ? body.paymentCollectionMode : before.paymentCollectionMode,
    revenueRecognitionPolicy: typeof body.revenueRecognitionPolicy === 'string' ? body.revenueRecognitionPolicy : before.revenueRecognitionPolicy,
    prorationPolicy: typeof body.prorationPolicy === 'string' ? body.prorationPolicy : before.prorationPolicy,
    payoutConfig: body.payoutConfig && typeof body.payoutConfig === 'object' ? { ...before.payoutConfig, ...(body.payoutConfig as object) } : before.payoutConfig,
    customExpenseCategories: Array.isArray(body.customExpenseCategories) ? body.customExpenseCategories : before.customExpenseCategories,
    futureRevenueSources: body.futureRevenueSources && typeof body.futureRevenueSources === 'object'
      ? { ...before.futureRevenueSources, ...(body.futureRevenueSources as object) }
      : before.futureRevenueSources,
  }

  await (payload as any).updateGlobal({
    slug: 'financial-settings',
    data: nextData,
    overrideAccess: true,
  })

  const after = await getFinancialSettings(payload)
  await writeFinancialAuditLog(payload, {
    action: 'settings_updated',
    entityType: 'financial-settings',
    entityId: 'global',
    actorId: admin.id,
    reason: typeof body.reason === 'string' ? body.reason : 'Financial settings updated',
    before,
    after,
  })
  return after
}

const SYSTEM_ACCOUNTS = [
  { code: 'BANK_MAIN', name: 'Wellfind Primary Bank', accountType: 'asset', subType: 'bank' },
  { code: 'RAZORPAY_CLEARING', name: 'Razorpay Payment Clearing', accountType: 'asset', subType: 'clearing' },
  { code: 'RECEIVABLE_TUITION', name: 'Commission & Tuition Receivables', accountType: 'asset', subType: 'receivable' },
  { code: 'PAYABLE_TEACHER', name: 'Teacher Payouts Payable', accountType: 'liability', subType: 'payable' },
  { code: 'PAYABLE_TESTER', name: 'Tester Payouts Payable', accountType: 'liability', subType: 'payable' },
  { code: 'REV_COMMISSION', name: 'Teacher Matching Commission', accountType: 'revenue', subType: 'revenue' },
  { code: 'REV_ASSESSMENT', name: 'Student Assessment Revenue', accountType: 'revenue', subType: 'revenue' },
  { code: 'REV_REGISTRATION', name: 'Teacher Registration Revenue', accountType: 'revenue', subType: 'revenue' },
  { code: 'EXP_OPERATING', name: 'Operating Expenses', accountType: 'expense', subType: 'expense' },
] as const

export async function ensureSystemAccounts(payload: Payload, req?: any): Promise<Map<string, number>> {
  const existing = await (payload as any).find({
    collection: 'financial-accounts',
    limit: 100,
    depth: 0,
    overrideAccess: true,
    ...(req ? { req } : {}),
  })
  const map = new Map<string, number>()
  for (const acc of existing.docs as Record<string, any>[]) {
    map.set(String(acc.code), Number(acc.id))
  }
  for (const def of SYSTEM_ACCOUNTS) {
    if (!map.has(def.code)) {
      const created = await (payload as any).create({
        collection: 'financial-accounts',
        data: { ...def, openingBalancePaise: 0, isSystem: true, isActive: true },
        overrideAccess: true,
        ...(req ? { req } : {}),
      })
      map.set(def.code, Number(created.id))
    }
  }
  return map
}
