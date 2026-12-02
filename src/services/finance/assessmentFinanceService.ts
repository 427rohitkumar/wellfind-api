import type { Payload } from 'payload'
import type { AuthUserRecord } from '@/lib/api'
import { extractRelationId, parsePaginationParams } from '@/lib/studentValidation'
import { ServiceError } from '@/services/studentService'
import { postLedgerEntry, postReversalEntry } from './ledgerService'
import { percentOfPaise, toPaise, toRupees } from './money'
import { getFinancialSettings, writeFinancialAuditLog } from './settingsService'
import { getTestRecordSets } from './testRecordFilter'

export async function snapshotAssessmentTerms(payload: Payload, mode: 'physical' | 'digital') {
  const settings = await getFinancialSettings(payload)
  const feeRupees = mode === 'physical' ? settings.physicalAssessmentFee : settings.onlineAssessmentFee
  const testerSharePercent = mode === 'physical' ? settings.physicalTesterSharePercent : settings.onlineTesterSharePercent
  const feePaise = toPaise(feeRupees)
  const testerPayoutPaise = percentOfPaise(feePaise, testerSharePercent)
  const wellfindSharePaise = feePaise - testerPayoutPaise
  return {
    fee: feeRupees,
    feePaise,
    testerSharePercent,
    testerPayoutPaise,
    wellfindSharePaise,
    rateSnapshot: {
      capturedAt: new Date().toISOString(),
      mode,
      feeRupees,
      testerSharePercent,
      testerPayoutPaise,
      wellfindSharePaise,
    },
  }
}

export async function getAssessmentRevenueSummary(payload: Payload, sp: URLSearchParams) {
  const settings = await getFinancialSettings(payload)
  const { page, limit } = parsePaginationParams(sp)
  const from = sp.get('from')
  const to = sp.get('to')
  const modeFilter = sp.get('mode')
  const payFilter = sp.get('paymentStatus')

  const and: Record<string, any>[] = []
  if (modeFilter === 'physical' || modeFilter === 'digital') and.push({ mode: { equals: modeFilter } })
  if (payFilter && payFilter !== 'all') and.push({ 'payment.status': { equals: payFilter } })
  if (from && !Number.isNaN(Date.parse(from))) and.push({ createdAt: { greater_than_equal: from } })
  if (to && !Number.isNaN(Date.parse(to))) and.push({ createdAt: { less_than_equal: to } })

  const allRes = await (payload as any).find({
    collection: 'enquiry-tests',
    where: and.length ? { and } : {},
    sort: '-createdAt',
    limit: 2000,
    depth: 1,
    overrideAccess: true,
  })

  const buildBucket = () => ({
    totalTests: 0,
    paidTests: 0,
    refundedTests: 0,
    cancelledTests: 0,
    totalCollectionPaise: 0,
    testerPayoutPaise: 0,
    wellfindSharePaise: 0,
    pendingTesterPayoutPaise: 0,
    paidTesterPayoutPaise: 0,
  })

  const testSets = await getTestRecordSets(payload)
  const physical = buildBucket()
  const online = buildBucket()
  const rows: Record<string, any>[] = []

  for (const t of allRes.docs as Record<string, any>[]) {
    if (testSets.testStudentEnquiryIds.has(Number(extractRelationId(t.studentEnquiry) || 0))) continue
    const isPhys = t.mode === 'physical'
    const bucket = isPhys ? physical : online
    const payStatus = t.payment?.status ?? 'pending'
    const feePaise = toPaise(t.fee)
    const sharePct =
      typeof t.testerSharePercent === 'number'
        ? t.testerSharePercent
        : isPhys
          ? settings.physicalTesterSharePercent
          : settings.onlineTesterSharePercent
    const testerPaise = typeof t.testerPayoutPaise === 'number' ? t.testerPayoutPaise : percentOfPaise(feePaise, sharePct)
    const wellfindPaise = typeof t.wellfindSharePaise === 'number' ? t.wellfindSharePaise : feePaise - testerPaise
    const testerPayoutStatus = t.testerPayoutStatus ?? (payStatus === 'paid' ? 'pending' : 'cancelled')

    bucket.totalTests += 1
    if (t.status === 'cancelled') bucket.cancelledTests += 1
    if (payStatus === 'refunded') bucket.refundedTests += 1
    if (payStatus === 'paid') {
      bucket.paidTests += 1
      bucket.totalCollectionPaise += feePaise
      bucket.testerPayoutPaise += testerPaise
      bucket.wellfindSharePaise += wellfindPaise
      if (testerPayoutStatus === 'paid') bucket.paidTesterPayoutPaise += testerPaise
      else if (testerPayoutStatus !== 'cancelled') bucket.pendingTesterPayoutPaise += testerPaise
    }

    const enquiry = t.studentEnquiry && typeof t.studentEnquiry === 'object' ? t.studentEnquiry : null
    const tester = t.tester && typeof t.tester === 'object' ? t.tester : null

    rows.push({
      id: t.id,
      transactionId: t.payment?.reference || t.payment?.razorpayOrderId || `AT-${t.id}`,
      studentName: enquiry?.name ?? 'Student',
      studentEnquiryId: extractRelationId(t.studentEnquiry),
      assessmentId: t.id,
      assessmentType: isPhys ? 'Physical Assessment' : 'Online Assessment',
      mode: t.mode,
      testStatus: t.status,
      studentPayment: toRupees(feePaise),
      testerSharePercent: sharePct,
      testerShare: toRupees(testerPaise),
      wellfindShare: toRupees(wellfindPaise),
      paymentStatus: payStatus,
      testerPayoutStatus,
      testerName: tester?.email ?? null,
      paymentDate: t.payment?.paidAt ?? t.createdAt,
      refundedAt: t.payment?.refundedAt ?? null,
    })
  }

  const totalDocs = rows.length
  const totalPages = Math.max(1, Math.ceil(totalDocs / limit))
  const start = (page - 1) * limit
  const paged = rows.slice(start, start + limit)

  const fmtBucket = (b: ReturnType<typeof buildBucket>) => ({
    totalTests: b.totalTests,
    paidTests: b.paidTests,
    refundedTests: b.refundedTests,
    cancelledTests: b.cancelledTests,
    totalCollection: toRupees(b.totalCollectionPaise),
    testerPayout: toRupees(b.testerPayoutPaise),
    wellfindShare: toRupees(b.wellfindSharePaise),
    pendingTesterPayout: toRupees(b.pendingTesterPayoutPaise),
    paidTesterPayout: toRupees(b.paidTesterPayoutPaise),
  })

  return {
    physical: fmtBucket(physical),
    online: fmtBucket(online),
    totals: {
      totalCollection: toRupees(physical.totalCollectionPaise + online.totalCollectionPaise),
      totalTesterPayout: toRupees(physical.testerPayoutPaise + online.testerPayoutPaise),
      totalWellfindShare: toRupees(physical.wellfindSharePaise + online.wellfindSharePaise),
      pendingTesterPayout: toRupees(physical.pendingTesterPayoutPaise + online.pendingTesterPayoutPaise),
    },
    transactions: {
      docs: paged,
      totalDocs,
      totalPages,
      page,
      limit,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    },
  }
}

export async function updateAssessmentFinanceAction(
  payload: Payload,
  testId: number,
  admin: AuthUserRecord,
  body: Record<string, unknown>,
) {
  const doc = (await (payload as any).findByID({
    collection: 'enquiry-tests',
    id: testId,
    depth: 0,
    disableErrors: true,
    overrideAccess: true,
  })) as Record<string, any> | null
  if (!doc) throw new ServiceError('Assessment record not found.', 404)

  const action = String(body.action || '')
  const settings = await getFinancialSettings(payload)
  const isPhys = doc.mode === 'physical'
  const feePaise = toPaise(doc.fee)
  const sharePct =
    typeof doc.testerSharePercent === 'number'
      ? doc.testerSharePercent
      : isPhys
        ? settings.physicalTesterSharePercent
        : settings.onlineTesterSharePercent
  const testerPaise = typeof doc.testerPayoutPaise === 'number' ? doc.testerPayoutPaise : percentOfPaise(feePaise, sharePct)
  const wellfindPaise = feePaise - testerPaise

  if (action === 'mark_tester_paid') {
    if (doc.payment?.status !== 'paid') {
      throw new ServiceError('Cannot pay tester before student assessment payment is settled.', 409)
    }
    if (doc.testerPayoutStatus === 'paid') {
      throw new ServiceError('Tester payout is already marked paid.', 409)
    }
    const ref = typeof body.reference === 'string' && body.reference.trim() ? body.reference.trim() : `TP-${doc.id}`
    const paidAt = new Date().toISOString()

    await (payload as any).update({
      collection: 'enquiry-tests',
      id: doc.id,
      data: {
        testerSharePercent: sharePct,
        testerPayoutPaise: testerPaise,
        wellfindSharePaise: wellfindPaise,
        testerPayoutStatus: 'paid',
        testerPayoutPaidAt: paidAt,
        testerPayoutReference: ref,
      },
      overrideAccess: true,
    })

    await postLedgerEntry(payload, {
      idempotencyKey: `TESTER_PAYOUT:${doc.id}`,
      transactionDate: paidAt,
      transactionType: 'tester_payout',
      financialCategory: 'direct_cost',
      sourceModule: 'assessments',
      collectionMode: 'platform',
      debitAccountCode: 'PAYABLE_TESTER',
      creditAccountCode: 'BANK_MAIN',
      grossAmountPaise: testerPaise,
      directCostPaise: testerPaise,
      netAmountPaise: -testerPaise,
      paymentMethod: typeof body.paymentMethod === 'string' ? body.paymentMethod : 'upi',
      paymentStatus: 'settled',
      referenceId: ref,
      description: `Tester payout for ${isPhys ? 'Physical' : 'Online'} Assessment #${doc.id}`,
      enquiryTestId: doc.id,
      createdById: admin.id,
    })

    await writeFinancialAuditLog(payload, {
      action: 'tester_payout_paid',
      entityType: 'enquiry-tests',
      entityId: doc.id,
      actorId: admin.id,
      reason: `Paid tester ${toRupees(testerPaise)} INR`,
    })
    return { id: doc.id, testerPayoutStatus: 'paid' }
  }

  if (action === 'refund') {
    if (doc.payment?.status !== 'paid') {
      throw new ServiceError('Only paid assessments can be refunded.', 409)
    }
    const reason = typeof body.reason === 'string' && body.reason.trim() ? body.reason.trim() : 'Assessment refunded'
    const refundedAt = new Date().toISOString()

    await (payload as any).update({
      collection: 'enquiry-tests',
      id: doc.id,
      data: {
        payment: { ...(doc.payment ?? {}), status: 'refunded', refundedAt, refundReason: reason.slice(0, 290) },
        testerPayoutStatus: doc.testerPayoutStatus === 'paid' ? 'paid' : 'cancelled',
      },
      overrideAccess: true,
    })

    // Find original ledger transaction if any and reverse it, else post refund entry
    const existingTxn = await (payload as any).find({
      collection: 'financial-transactions',
      where: { enquiryTest: { equals: doc.id }, transactionType: { in: ['physical_assessment_collection', 'online_assessment_collection'] } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    if (existingTxn.docs[0]) {
      await postReversalEntry(payload, existingTxn.docs[0].id, admin, reason)
    } else {
      await postLedgerEntry(payload, {
        idempotencyKey: `TEST_REFUND:${doc.id}`,
        transactionDate: refundedAt,
        transactionType: 'refund',
        financialCategory: 'adjustment',
        sourceModule: 'assessments',
        collectionMode: 'platform',
        grossAmountPaise: -feePaise,
        directCostPaise: 0,
        netAmountPaise: -feePaise,
        paymentStatus: 'refunded',
        referenceId: `REFUND-TEST-${doc.id}`,
        description: `Refund for Assessment #${doc.id}: ${reason}`,
        enquiryTestId: doc.id,
        createdById: admin.id,
      })
    }

    await writeFinancialAuditLog(payload, {
      action: 'assessment_refunded',
      entityType: 'enquiry-tests',
      entityId: doc.id,
      actorId: admin.id,
      reason,
    })
    return { id: doc.id, paymentStatus: 'refunded' }
  }

  throw new ServiceError('Unsupported assessment finance action.', 400)
}
