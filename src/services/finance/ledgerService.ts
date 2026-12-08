import { randomBytes } from 'node:crypto'
import type { Payload } from 'payload'
import type { AuthUserRecord } from '@/lib/api'
import { extractRelationId, parsePaginationParams } from '@/lib/studentValidation'
import { ServiceError } from '@/services/studentService'
import { toPaise, toRupees } from './money'
import { ensureSystemAccounts, getFinancialSettings, writeFinancialAuditLog } from './settingsService'

export interface PostLedgerInput {
  idempotencyKey: string
  transactionDate: string
  transactionType: string
  financialCategory: string
  sourceModule: string
  collectionMode?: 'platform' | 'direct_to_teacher' | 'hybrid'
  debitAccountCode?: string
  creditAccountCode?: string
  grossAmountPaise: number
  directCostPaise?: number
  netAmountPaise?: number
  paymentMethod?: string
  paymentStatus?: 'pending' | 'settled' | 'failed' | 'refunded' | 'reversed' | 'cancelled'
  isTestMode?: boolean
  referenceId?: string
  description?: string
  studentId?: number | null
  teacherId?: number | null
  allocationId?: number | null
  enquiryTestId?: number | null
  studentTestPaymentId?: number | null
  paymentId?: number | null
  teacherPayoutId?: number | null
  expenseId?: number | null
  commissionRecordId?: number | null
  reversalOfId?: number | null
  rateSnapshot?: unknown
  createdById?: number | null
}

function makeTransactionCode(dateIso: string): string {
  const day = dateIso.slice(0, 10).replace(/-/g, '')
  const rand = randomBytes(3).toString('hex').toUpperCase()
  return `TXN-${day}-${rand}`
}

export function serializeTransaction(doc: Record<string, any>) {
  const student = doc.student && typeof doc.student === 'object' ? doc.student : null
  const teacher = doc.teacher && typeof doc.teacher === 'object' ? doc.teacher : null
  return {
    id: doc.id,
    transactionCode: doc.transactionCode,
    idempotencyKey: doc.idempotencyKey,
    transactionDate: doc.transactionDate,
    transactionType: doc.transactionType,
    financialCategory: doc.financialCategory,
    sourceModule: doc.sourceModule,
    collectionMode: doc.collectionMode,
    grossAmount: toRupees(doc.grossAmountPaise),
    grossAmountPaise: Number(doc.grossAmountPaise || 0),
    directCost: toRupees(doc.directCostPaise || 0),
    directCostPaise: Number(doc.directCostPaise || 0),
    netAmount: toRupees(doc.netAmountPaise),
    netAmountPaise: Number(doc.netAmountPaise || 0),
    currency: doc.currency || 'INR',
    paymentMethod: doc.paymentMethod ?? null,
    paymentStatus: doc.paymentStatus,
    isTestMode: Boolean(doc.isTestMode),
    referenceId: doc.referenceId ?? null,
    description: doc.description ?? null,
    studentId: extractRelationId(doc.student),
    studentName: student?.name ?? null,
    teacherId: extractRelationId(doc.teacher),
    teacherName: teacher?.name ?? null,
    allocationId: extractRelationId(doc.allocation),
    enquiryTestId: extractRelationId(doc.enquiryTest),
    paymentId: extractRelationId(doc.payment),
    teacherPayoutId: extractRelationId(doc.teacherPayout),
    expenseId: extractRelationId(doc.expense),
    commissionRecordId: extractRelationId(doc.commissionRecord),
    reversalOfId: extractRelationId(doc.reversalOf),
    rateSnapshot: doc.rateSnapshot ?? null,
    createdById: extractRelationId(doc.createdBy),
    createdAt: doc.createdAt,
  }
}

export async function postLedgerEntry(payload: Payload, input: PostLedgerInput, req?: any) {
  const existing = await (payload as any).find({
    collection: 'financial-transactions',
    where: { idempotencyKey: { equals: input.idempotencyKey } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
    ...(req ? { req } : {}),
  })
  if (existing.docs[0]) return existing.docs[0] as Record<string, any>

  const accounts = await ensureSystemAccounts(payload, req)
  const gross = Math.round(input.grossAmountPaise)
  const directCost = Math.round(input.directCostPaise ?? 0)
  const net = input.netAmountPaise !== undefined ? Math.round(input.netAmountPaise) : gross - directCost

  const created = await (payload as any).create({
    collection: 'financial-transactions',
    data: {
      transactionCode: makeTransactionCode(input.transactionDate),
      idempotencyKey: input.idempotencyKey,
      transactionDate: input.transactionDate,
      transactionType: input.transactionType,
      financialCategory: input.financialCategory,
      sourceModule: input.sourceModule,
      collectionMode: input.collectionMode ?? 'platform',
      debitAccount: input.debitAccountCode ? accounts.get(input.debitAccountCode) : undefined,
      creditAccount: input.creditAccountCode ? accounts.get(input.creditAccountCode) : undefined,
      grossAmountPaise: gross,
      directCostPaise: directCost,
      netAmountPaise: net,
      currency: 'INR',
      paymentMethod: input.paymentMethod ?? undefined,
      paymentStatus: input.paymentStatus ?? 'settled',
      isTestMode: Boolean(input.isTestMode),
      referenceId: input.referenceId?.slice(0, 160),
      description: input.description?.slice(0, 1000),
      student: input.studentId ?? undefined,
      teacher: input.teacherId ?? undefined,
      allocation: input.allocationId ?? undefined,
      enquiryTest: input.enquiryTestId ?? undefined,
      studentTestPayment: input.studentTestPaymentId ?? undefined,
      payment: input.paymentId ?? undefined,
      teacherPayout: input.teacherPayoutId ?? undefined,
      expense: input.expenseId ?? undefined,
      commissionRecord: input.commissionRecordId ?? undefined,
      reversalOf: input.reversalOfId ?? undefined,
      rateSnapshot: input.rateSnapshot ?? undefined,
      createdBy: input.createdById ?? undefined,
    },
    overrideAccess: true,
    ...(req ? { req } : {}),
  })
  return created as Record<string, any>
}

export async function postReversalEntry(
  payload: Payload,
  originalId: number,
  admin: AuthUserRecord | null,
  reason: string,
  req?: any,
) {
  const original = (await (payload as any).findByID({
    collection: 'financial-transactions',
    id: originalId,
    depth: 0,
    disableErrors: true,
    overrideAccess: true,
    ...(req ? { req } : {}),
  })) as Record<string, any> | null
  if (!original) throw new ServiceError('Original transaction not found.', 404)

  const idempotencyKey = `REV:${original.id}`
  const rev = await postLedgerEntry(
    payload,
    {
      idempotencyKey,
      transactionDate: new Date().toISOString(),
      transactionType: 'reversal',
      financialCategory: 'adjustment',
      sourceModule: original.sourceModule,
      collectionMode: original.collectionMode,
      grossAmountPaise: -Number(original.grossAmountPaise || 0),
      directCostPaise: -Number(original.directCostPaise || 0),
      netAmountPaise: -Number(original.netAmountPaise || 0),
      paymentMethod: original.paymentMethod,
      paymentStatus: 'reversed',
      isTestMode: Boolean(original.isTestMode),
      referenceId: original.transactionCode,
      description: `Reversal of ${original.transactionCode}: ${reason}`.slice(0, 1000),
      studentId: extractRelationId(original.student) as number | null,
      teacherId: extractRelationId(original.teacher) as number | null,
      allocationId: extractRelationId(original.allocation) as number | null,
      enquiryTestId: extractRelationId(original.enquiryTest) as number | null,
      paymentId: extractRelationId(original.payment) as number | null,
      teacherPayoutId: extractRelationId(original.teacherPayout) as number | null,
      expenseId: extractRelationId(original.expense) as number | null,
      commissionRecordId: extractRelationId(original.commissionRecord) as number | null,
      reversalOfId: original.id,
      createdById: admin?.id ?? null,
    },
    req,
  )

  await writeFinancialAuditLog(
    payload,
    {
      action: 'transaction_reversed',
      entityType: 'financial-transactions',
      entityId: original.id,
      actorId: admin?.id ?? null,
      reason,
      before: { transactionCode: original.transactionCode, netAmountPaise: original.netAmountPaise },
      after: { reversalCode: rev.transactionCode, netAmountPaise: rev.netAmountPaise },
    },
    req,
  )
  return serializeTransaction(rev)
}

export async function listTransactions(payload: Payload, sp: URLSearchParams) {
  const { page, limit } = parsePaginationParams(sp)
  const and: Record<string, any>[] = []

  const type = sp.get('type')
  if (type && type !== 'all') and.push({ transactionType: { equals: type } })
  const category = sp.get('category')
  if (category && category !== 'all') and.push({ financialCategory: { equals: category } })
  const sourceModule = sp.get('sourceModule')
  if (sourceModule && sourceModule !== 'all') and.push({ sourceModule: { equals: sourceModule } })
  const status = sp.get('status')
  if (status && status !== 'all') and.push({ paymentStatus: { equals: status } })
  const collectionMode = sp.get('collectionMode')
  if (collectionMode && collectionMode !== 'all') and.push({ collectionMode: { equals: collectionMode } })

  const includeTest = sp.get('includeTest') === 'true'
  if (!includeTest) {
    and.push({ isTestMode: { equals: false } })
  }

  const from = sp.get('from')
  const to = sp.get('to')
  if (from && !Number.isNaN(Date.parse(from))) and.push({ transactionDate: { greater_than_equal: from } })
  if (to && !Number.isNaN(Date.parse(to))) and.push({ transactionDate: { less_than_equal: to } })

  const search = sp.get('search')?.trim()
  if (search) {
    and.push({
      or: [
        { transactionCode: { contains: search } },
        { referenceId: { contains: search } },
        { description: { contains: search } },
      ],
    })
  }

  const res = await (payload as any).find({
    collection: 'financial-transactions',
    where: and.length ? { and } : {},
    sort: '-transactionDate',
    page,
    limit,
    depth: 1,
    overrideAccess: true,
  })

  const { getTestRecordSets, isTestTransaction } = await import('./testRecordFilter')
  const testSets = includeTest ? null : await getTestRecordSets(payload)
  const visibleDocs = (res.docs as Record<string, any>[]).filter(
    (t) => includeTest || !isTestTransaction(t, testSets!),
  )

  return {
    docs: visibleDocs.map(serializeTransaction),
    totalDocs: Number(res.totalDocs ?? 0),
    totalPages: Number(res.totalPages ?? 1),
    page: Number(res.page ?? page),
    limit: Number(res.limit ?? limit),
    hasNextPage: Boolean(res.hasNextPage),
    hasPrevPage: Boolean(res.hasPrevPage),
  }
}

/**
 * Idempotently bridges existing operational records (Payments, EnquiryTests, StudentTestPayments, TeacherPayouts)
 * into FinancialTransactions so historical real data appears in the ledger without duplicates.
 */
export async function syncExistingOperationalDataToLedger(payload: Payload) {
  const settings = await getFinancialSettings(payload)
  const { getTestRecordSets } = await import('./testRecordFilter')
  const testSets = await getTestRecordSets(payload)

  // 1. Payments (registration & tuition)
  const payRes = await (payload as any).find({
    collection: 'payments',
    where: { status: { in: ['paid', 'refunded'] } },
    limit: 2000,
    depth: 0,
    overrideAccess: true,
  })
  for (const p of payRes.docs as Record<string, any>[]) {
    if (p.category === 'teacher_registration') {
      await postLedgerEntry(payload, {
        idempotencyKey: `SYNC:PAY:${p.id}`,
        transactionDate: p.paidAt || p.createdAt,
        transactionType: 'teacher_registration_fee',
        financialCategory: 'revenue',
        sourceModule: 'registration',
        collectionMode: 'platform',
        debitAccountCode: 'RAZORPAY_CLEARING',
        creditAccountCode: 'REV_REGISTRATION',
        grossAmountPaise: toPaise(p.amount),
        directCostPaise: 0,
        netAmountPaise: toPaise(p.amount),
        paymentMethod: p.method || p.gateway || 'razorpay',
        paymentStatus: p.status === 'refunded' ? 'refunded' : 'settled',
        isTestMode: p.mode === 'test',
        referenceId: p.razorpayPaymentId || p.razorpayOrderId || `PAY-${p.id}`,
        description: p.description || `Teacher registration fee (${p.payerName || 'Teacher'})`,
        paymentId: p.id,
      })
    }
  }

  // 2. EnquiryTests (physical ₹99 / digital ₹49)
  const testRes = await (payload as any).find({
    collection: 'enquiry-tests',
    where: { 'payment.status': { in: ['paid', 'refunded'] } },
    limit: 2000,
    depth: 1,
    overrideAccess: true,
  })
  for (const t of testRes.docs as Record<string, any>[]) {
    const isPhysical = t.mode === 'physical'
    const feePaise = toPaise(t.fee)
    const testerSharePct = typeof t.testerSharePercent === 'number'
      ? t.testerSharePercent
      : isPhysical
        ? settings.physicalTesterSharePercent
        : settings.onlineTesterSharePercent
    const testerPayoutPaise = typeof t.testerPayoutPaise === 'number'
      ? t.testerPayoutPaise
      : Math.round((feePaise * testerSharePct) / 100)
    const wellfindSharePaise = feePaise - testerPayoutPaise

    await postLedgerEntry(payload, {
      idempotencyKey: `SYNC:ENQTEST:${t.id}`,
      transactionDate: t.payment?.paidAt || t.createdAt,
      transactionType: isPhysical ? 'physical_assessment_collection' : 'online_assessment_collection',
      financialCategory: 'revenue',
      sourceModule: 'assessments',
      collectionMode: 'platform',
      debitAccountCode: 'RAZORPAY_CLEARING',
      creditAccountCode: 'REV_ASSESSMENT',
      grossAmountPaise: feePaise,
      directCostPaise: testerPayoutPaise,
      netAmountPaise: wellfindSharePaise,
      paymentMethod: t.payment?.razorpayOrderId ? 'razorpay' : 'manual',
      paymentStatus: t.payment?.status === 'refunded' ? 'refunded' : 'settled',
      isTestMode:
        t.payment?.gatewayMode === 'test' ||
        (typeof t.studentEnquiry === 'object' && t.studentEnquiry !== null && Boolean(t.studentEnquiry.isTestRecord)) ||
        testSets.testStudentEnquiryIds.has(Number(extractRelationId(t.studentEnquiry) || 0)),
      referenceId: t.payment?.reference || `TEST-${t.id}`,
      description: `${isPhysical ? 'Physical' : 'Online'} Assessment (#${t.id})`,
      enquiryTestId: t.id,
      rateSnapshot: { feePaise, testerSharePct, testerPayoutPaise, wellfindSharePaise },
    })
  }

  // 3. TeacherPayouts (paid)
  const payoutRes = await (payload as any).find({
    collection: 'teacher-payouts',
    limit: 2000,
    depth: 0,
    overrideAccess: true,
  })
  for (const po of payoutRes.docs as Record<string, any>[]) {
    if (po.status && po.status !== 'paid') continue
    const amtPaise = toPaise(po.amount)
    const tid = extractRelationId(po.teacher)
    const aid = extractRelationId(po.allocation)
    const isTestPayout =
      (tid ? testSets.testTeacherProfileIds.has(Number(tid)) : false) ||
      (aid ? testSets.testAllocationIds.has(Number(aid)) : false)
    await postLedgerEntry(payload, {
      idempotencyKey: `SYNC:PAYOUT:${po.id}`,
      transactionDate: po.paidAt || po.createdAt,
      transactionType: 'teacher_payout',
      financialCategory: 'direct_cost',
      sourceModule: 'payouts',
      collectionMode: 'platform',
      debitAccountCode: 'PAYABLE_TEACHER',
      creditAccountCode: 'BANK_MAIN',
      grossAmountPaise: amtPaise,
      directCostPaise: amtPaise,
      netAmountPaise: -amtPaise,
      paymentMethod: po.paymentMethod || 'upi',
      paymentStatus: 'settled',
      isTestMode: isTestPayout,
      referenceId: po.utr || po.razorpayPayoutId || po.reference || `PO-${po.id}`,
      description: `Teacher payout for ${po.month} (Allocation #${aid})`,
      teacherId: tid as number | null,
      allocationId: aid as number | null,
      teacherPayoutId: po.id,
    })
  }
}
