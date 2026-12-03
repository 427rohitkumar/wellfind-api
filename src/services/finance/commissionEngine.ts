import { commitTransaction, initTransaction, killTransaction, type Payload } from 'payload'
import type { AuthUserRecord } from '@/lib/api'
import { extractRelationId } from '@/lib/studentValidation'
import { ServiceError } from '@/services/studentService'
import { calcProrationForMonth, currentMonthIST } from './dates'
import { postLedgerEntry } from './ledgerService'
import { calcCommissionFromFeeAndPayout, toPaise, toRupees } from './money'
import { getFinancialSettings, writeFinancialAuditLog } from './settingsService'

async function runTx<T>(payload: Payload, user: AuthUserRecord | null, fn: (txReq: any) => Promise<T>): Promise<T> {
  const txReq: any = { payload, ...(user ? { user } : {}) }
  const started = await initTransaction(txReq)
  try {
    const out = await fn(txReq)
    if (started) await commitTransaction(txReq)
    return out
  } catch (err) {
    if (started) await killTransaction(txReq)
    throw err
  }
}

export async function validateCommissionPolicy(
  payload: Payload,
  parentFeePaise: number,
  teacherPayoutPaise: number,
  opts?: { overrideApproved?: boolean; overrideReason?: string; isSuperAdmin?: boolean },
) {
  const settings = await getFinancialSettings(payload)
  if (parentFeePaise <= 0) {
    throw new ServiceError('Parent monthly fee must be greater than zero.', 400, [{ field: 'monthlyFee', message: 'Must be positive.' }])
  }
  if (teacherPayoutPaise < 0 || teacherPayoutPaise > parentFeePaise) {
    throw new ServiceError('Teacher payout must be between 0 and parent monthly fee.', 400, [{ field: 'teacherPayout', message: 'Invalid teacher payout.' }])
  }

  const split = calcCommissionFromFeeAndPayout(parentFeePaise, teacherPayoutPaise)
  const outOfRange =
    split.commissionPercent < settings.minCommissionPercent ||
    split.commissionPercent > settings.maxCommissionPercent

  if (outOfRange) {
    if (!opts?.overrideApproved || !opts?.isSuperAdmin || !settings.allowCommissionOverride) {
      throw new ServiceError(
        `Commission (${split.commissionPercent}%) must be between ${settings.minCommissionPercent}% and ${settings.maxCommissionPercent}% unless approved with a Super Admin override.`,
        400,
        [{ field: 'commissionPercent', message: `Must be between ${settings.minCommissionPercent}% and ${settings.maxCommissionPercent}%.` }],
      )
    }
    if (!opts.overrideReason || opts.overrideReason.trim().length < 5) {
      throw new ServiceError('Provide an override reason (at least 5 characters) when exceeding the standard 5%–25% commission range.', 400, [
        { field: 'overrideReason', message: 'Override reason is required.' },
      ])
    }
  }
  return { ...split, outOfRange }
}

/**
 * Records or updates the active FinancialAgreement for an allocation (preserves historical rates).
 */
export async function syncAgreementForAllocation(
  payload: Payload,
  allocation: Record<string, any>,
  admin: AuthUserRecord | null,
  opts?: {
    overrideApproved?: boolean
    overrideReason?: string
    collectionMode?: 'platform' | 'direct_to_teacher' | 'hybrid'
  },
  req?: any,
) {
  if (typeof allocation.monthlyFee !== 'number' || allocation.monthlyFee <= 0) return null
  const parentFeePaise = toPaise(allocation.monthlyFee)
  const teacherPayoutPaise =
    typeof allocation.teacherPayout === 'number'
      ? toPaise(allocation.teacherPayout)
      : parentFeePaise - Math.round((parentFeePaise * Number(allocation.commissionPercent ?? 15)) / 100)
  const split = calcCommissionFromFeeAndPayout(parentFeePaise, teacherPayoutPaise)
  const nowIso = new Date().toISOString()

  // Close previous active agreement if terms changed
  const prevRes = await (payload as any).find({
    collection: 'financial-agreements',
    where: { and: [{ allocation: { equals: allocation.id } }, { isActive: { equals: true } }] },
    limit: 10,
    depth: 0,
    overrideAccess: true,
    ...(req ? { req } : {}),
  })
  for (const prev of prevRes.docs as Record<string, any>[]) {
    if (
      prev.parentMonthlyFeePaise === split.parentFeePaise &&
      prev.teacherMonthlyPayoutPaise === split.teacherPayoutPaise &&
      prev.collectionMode === (opts?.collectionMode || allocation.collectionMode || 'hybrid')
    ) {
      return prev
    }
    await (payload as any).update({
      collection: 'financial-agreements',
      id: prev.id,
      data: { isActive: false, effectiveTo: nowIso },
      overrideAccess: true,
      ...(req ? { req } : {}),
    })
  }

  const created = await (payload as any).create({
    collection: 'financial-agreements',
    data: {
      allocation: allocation.id,
      student: extractRelationId(allocation.student),
      teacher: extractRelationId(allocation.teacher),
      parentMonthlyFeePaise: split.parentFeePaise,
      teacherMonthlyPayoutPaise: split.teacherPayoutPaise,
      wellfindCommissionPaise: split.commissionPaise,
      commissionPercent: split.commissionPercent,
      collectionMode: opts?.collectionMode || allocation.collectionMode || 'hybrid',
      effectiveFrom: allocation.effectiveStartDate || allocation.allocatedAt || nowIso,
      isActive: true,
      overrideApproved: Boolean(opts?.overrideApproved),
      overrideReason: opts?.overrideReason?.trim(),
      overrideBy: opts?.overrideApproved ? admin?.id : undefined,
      createdBy: admin?.id,
    },
    overrideAccess: true,
    ...(req ? { req } : {}),
  })

  if (opts?.overrideApproved && opts.overrideReason) {
    await writeFinancialAuditLog(
      payload,
      {
        action: 'commission_override',
        entityType: 'teacher-allocations',
        entityId: allocation.id,
        actorId: admin?.id ?? null,
        reason: opts.overrideReason,
        after: {
          parentFeePaise: split.parentFeePaise,
          teacherPayoutPaise: split.teacherPayoutPaise,
          commissionPercent: split.commissionPercent,
        },
      },
      req,
    )
  }

  return created as Record<string, any>
}

/**
 * Generates idempotent MonthlyCommissionRecords for all eligible allocations in `periodMonth` (`YYYY-MM`).
 * Only financially active/accepted/completed/cancelled allocations with fee terms in that month are processed.
 */
export async function generateMonthlyCommissionRecords(
  payload: Payload,
  periodMonth = currentMonthIST(),
  admin: AuthUserRecord | null = null,
) {
  const settings = await getFinancialSettings(payload)
  const allocsRes = await (payload as any).find({
    collection: 'teacher-allocations',
    where: { status: { in: ['accepted', 'active', 'paused', 'completed', 'cancelled'] } },
    limit: 1000,
    depth: 1,
    overrideAccess: true,
  })

  let createdCount = 0
  let updatedCount = 0
  let skippedCount = 0

  await runTx(payload, admin, async (txReq) => {
    for (const alloc of allocsRes.docs as Record<string, any>[]) {
      if (typeof alloc.monthlyFee !== 'number' || alloc.monthlyFee <= 0) {
        skippedCount += 1
        continue
      }
      // Paused allocations do not accrue new monthly commission unless active in that month
      if (alloc.status === 'paused' && alloc.pausedAt && String(alloc.pausedAt).slice(0, 7) < periodMonth) {
        skippedCount += 1
        continue
      }

      const startIso = alloc.effectiveStartDate || alloc.allocatedAt || alloc.createdAt
      const endHistory = (Array.isArray(alloc.statusHistory) ? alloc.statusHistory : [])
        .filter((h: any) => ['completed', 'cancelled', 'paused'].includes(h.toStatus))
        .pop()
      const endIso =
        alloc.effectiveEndDate ||
        (['completed', 'cancelled'].includes(alloc.status) ? endHistory?.changedAt || alloc.updatedAt : null)

      const proration = calcProrationForMonth(startIso, endIso, periodMonth, settings.prorationPolicy)
      if (proration.activeDays <= 0 || proration.prorationFactor <= 0) {
        skippedCount += 1
        continue
      }

      const idempotencyKey = `MCR:${alloc.id}:${periodMonth}`
      const existing = await (payload as any).find({
        collection: 'monthly-commission-records',
        where: { idempotencyKey: { equals: idempotencyKey } },
        limit: 1,
        depth: 0,
        overrideAccess: true,
        req: txReq,
      })

      const agreement = await syncAgreementForAllocation(payload, alloc, admin, undefined, txReq)
      const fullFeePaise = agreement ? Number(agreement.parentMonthlyFeePaise) : toPaise(alloc.monthlyFee)
      const fullPayoutPaise = agreement
        ? Number(agreement.teacherMonthlyPayoutPaise)
        : toPaise(alloc.teacherPayout ?? alloc.monthlyFee)

      const parentFeePaise = Math.round(fullFeePaise * proration.prorationFactor)
      const teacherPayablePaise = Math.round(fullPayoutPaise * proration.prorationFactor)
      const split = calcCommissionFromFeeAndPayout(parentFeePaise, teacherPayablePaise)

      if (existing.docs.length > 0) {
        const existingDoc = existing.docs[0] as Record<string, any>
        const isUnsettled =
          existingDoc.payoutStatus === 'pending' &&
          Number(existingDoc.paidAmountPaise || 0) === 0 &&
          Number(existingDoc.collectedAmountPaise || 0) === 0
        const termsChanged =
          Number(existingDoc.prorationFactor) !== proration.prorationFactor ||
          Number(existingDoc.parentFeePaise) !== split.parentFeePaise ||
          Number(existingDoc.teacherPayablePaise) !== split.teacherPayoutPaise ||
          Number(existingDoc.commissionPaise) !== split.commissionPaise

        if (isUnsettled && termsChanged) {
          await (payload as any).update({
            collection: 'monthly-commission-records',
            id: existingDoc.id,
            data: {
              activeDays: proration.activeDays,
              totalDaysInMonth: proration.totalDaysInMonth,
              prorationFactor: proration.prorationFactor,
              parentFeePaise: split.parentFeePaise,
              teacherPayablePaise: split.teacherPayoutPaise,
              commissionPaise: split.commissionPaise,
              commissionPercent: split.commissionPercent,
            },
            overrideAccess: true,
            req: txReq,
          })
          updatedCount += 1
        } else {
          skippedCount += 1
        }
        continue
      }
      const collectionMode = (alloc.collectionMode || settings.paymentCollectionMode || 'hybrid') as
        | 'platform'
        | 'direct_to_teacher'
        | 'hybrid'

      // Check if TeacherPayouts already has a paid row for this allocation + month
      const paidRes = await (payload as any).find({
        collection: 'teacher-payouts',
        where: { and: [{ allocation: { equals: alloc.id } }, { month: { equals: periodMonth } }, { status: { equals: 'paid' } }] },
        limit: 10,
        depth: 0,
        overrideAccess: true,
        req: txReq,
      })
      const paidAmountPaise = (paidRes.docs as Record<string, any>[]).reduce((s, p) => s + toPaise(p.amount), 0)
      const payoutStatus =
        paidAmountPaise >= teacherPayablePaise && teacherPayablePaise > 0
          ? 'paid'
          : paidAmountPaise > 0
            ? 'processing'
            : 'pending'

      const rec = await (payload as any).create({
        collection: 'monthly-commission-records',
        data: {
          idempotencyKey,
          allocation: alloc.id,
          agreement: agreement?.id ?? undefined,
          student: extractRelationId(alloc.student),
          teacher: extractRelationId(alloc.teacher),
          periodMonth,
          activeDays: proration.activeDays,
          totalDaysInMonth: proration.totalDaysInMonth,
          prorationFactor: proration.prorationFactor,
          parentFeePaise: split.parentFeePaise,
          teacherPayablePaise: split.teacherPayoutPaise,
          commissionPaise: split.commissionPaise,
          commissionPercent: split.commissionPercent,
          collectionMode,
          tuitionCollectionStatus: collectionMode === 'direct_to_teacher' ? 'direct_to_teacher' : 'pending',
          collectedAmountPaise: 0,
          commissionStatus: collectionMode === 'direct_to_teacher' ? 'receivable' : 'accrued',
          payoutStatus,
          paidAmountPaise,
        },
        overrideAccess: true,
        req: txReq,
      })

      // Post accrual/receivable ledger entry if accrual recognition is enabled
      if (settings.revenueRecognitionPolicy === 'accrual_on_active' && split.commissionPaise > 0) {
        await postLedgerEntry(
          payload,
          {
            idempotencyKey: `COMM_ACCRUAL:${alloc.id}:${periodMonth}`,
            transactionDate: `${periodMonth}-01T00:00:00.000Z`,
            transactionType: 'teacher_commission',
            financialCategory: 'revenue',
            sourceModule: 'allocations',
            collectionMode,
            debitAccountCode: 'RECEIVABLE_TUITION',
            creditAccountCode: 'REV_COMMISSION',
            grossAmountPaise: split.commissionPaise,
            directCostPaise: 0,
            netAmountPaise: split.commissionPaise,
            paymentStatus: 'pending',
            referenceId: idempotencyKey,
            description: `Accrued Wellfind commission (${split.commissionPercent}%) for Allocation #${alloc.id} (${periodMonth})`,
            studentId: extractRelationId(alloc.student) as number | null,
            teacherId: extractRelationId(alloc.teacher) as number | null,
            allocationId: alloc.id,
            commissionRecordId: rec.id,
            createdById: admin?.id ?? null,
          },
          txReq,
        )
      }

      createdCount += 1
    }
  })

  return { periodMonth, createdCount, updatedCount, skippedCount }
}

/**
 * Records parent tuition payment or commission collection against a MonthlyCommissionRecord.
 */
export async function recordTuitionCollection(
  payload: Payload,
  recordId: number,
  admin: AuthUserRecord,
  body: Record<string, unknown>,
) {
  const rec = (await (payload as any).findByID({
    collection: 'monthly-commission-records',
    id: recordId,
    depth: 0,
    disableErrors: true,
    overrideAccess: true,
  })) as Record<string, any> | null
  if (!rec) throw new ServiceError('Monthly commission record not found.', 404)

  const amountRupees = Number(body.amount)
  if (!Number.isFinite(amountRupees) || amountRupees <= 0) {
    throw new ServiceError('Amount must be a positive number.', 400, [{ field: 'amount', message: 'Invalid amount.' }])
  }
  const amountPaise = toPaise(amountRupees)
  const mode = (body.collectionMode || rec.collectionMode || 'platform') as 'platform' | 'direct_to_teacher' | 'hybrid'
  const method = typeof body.paymentMethod === 'string' ? body.paymentMethod.trim() : 'upi'
  const ref = typeof body.referenceId === 'string' ? body.referenceId.trim() : `COL-${rec.id}-${Date.now()}`
  const paidAt = typeof body.paidAt === 'string' && !Number.isNaN(Date.parse(body.paidAt)) ? body.paidAt : new Date().toISOString()

  return runTx(payload, admin, async (txReq) => {
    const prevCollected = Number(rec.collectedAmountPaise || 0)
    const nextCollected = prevCollected + amountPaise
    const targetTotal = mode === 'direct_to_teacher' ? Number(rec.commissionPaise) : Number(rec.parentFeePaise)
    const nextStatus = nextCollected >= targetTotal ? 'collected' : 'partial'

    const updated = await (payload as any).update({
      collection: 'monthly-commission-records',
      id: rec.id,
      data: {
        collectionMode: mode,
        collectedAmountPaise: nextCollected,
        tuitionCollectionStatus: nextStatus,
        commissionStatus: nextStatus === 'collected' ? 'collected' : 'accrued',
      },
      overrideAccess: true,
      req: txReq,
    })

    if (mode === 'direct_to_teacher') {
      // Parent paid teacher directly: Wellfind records only its commission received, never full parent tuition
      await postLedgerEntry(
        payload,
        {
          idempotencyKey: `COL:${rec.id}:${ref}`,
          transactionDate: paidAt,
          transactionType: 'teacher_commission',
          financialCategory: 'revenue',
          sourceModule: 'allocations',
          collectionMode: 'direct_to_teacher',
          debitAccountCode: 'BANK_MAIN',
          creditAccountCode: 'REV_COMMISSION',
          grossAmountPaise: amountPaise,
          directCostPaise: 0,
          netAmountPaise: amountPaise,
          paymentMethod: method,
          paymentStatus: 'settled',
          referenceId: ref,
          description: `Direct-to-teacher commission collected for ${rec.periodMonth} (Allocation #${extractRelationId(rec.allocation)})`,
          studentId: extractRelationId(rec.student) as number | null,
          teacherId: extractRelationId(rec.teacher) as number | null,
          allocationId: extractRelationId(rec.allocation) as number | null,
          commissionRecordId: rec.id,
          createdById: admin.id,
        },
        txReq,
      )
    } else {
      // Platform collected: full parent tuition inflow, with teacher payout as direct cost
      const ratio = Number(rec.parentFeePaise) > 0 ? Math.min(1, amountPaise / Number(rec.parentFeePaise)) : 1
      const directCost = Math.round(Number(rec.teacherPayablePaise) * ratio)
      await postLedgerEntry(
        payload,
        {
          idempotencyKey: `COL:${rec.id}:${ref}`,
          transactionDate: paidAt,
          transactionType: 'tuition_collection',
          financialCategory: 'revenue',
          sourceModule: 'allocations',
          collectionMode: mode,
          debitAccountCode: 'BANK_MAIN',
          creditAccountCode: 'REV_COMMISSION',
          grossAmountPaise: amountPaise,
          directCostPaise: directCost,
          netAmountPaise: amountPaise - directCost,
          paymentMethod: method,
          paymentStatus: 'settled',
          referenceId: ref,
          description: `Platform tuition collection for ${rec.periodMonth} (Allocation #${extractRelationId(rec.allocation)})`,
          studentId: extractRelationId(rec.student) as number | null,
          teacherId: extractRelationId(rec.teacher) as number | null,
          allocationId: extractRelationId(rec.allocation) as number | null,
          commissionRecordId: rec.id,
          createdById: admin.id,
        },
        txReq,
      )
    }

    await writeFinancialAuditLog(
      payload,
      {
        action: 'tuition_collection_recorded',
        entityType: 'monthly-commission-records',
        entityId: rec.id,
        actorId: admin.id,
        reason: `Collected ${amountRupees} (${mode})`,
        before: { collectedAmountPaise: prevCollected, status: rec.tuitionCollectionStatus },
        after: { collectedAmountPaise: nextCollected, status: nextStatus },
      },
      txReq,
    )

    return updated
  })
}

export async function getTeacherCommissionDashboard(payload: Payload, sp: URLSearchParams) {
  const month = sp.get('month') || currentMonthIST()
  // Ensure records exist for requested month if requested
  if (sp.get('sync') !== 'false') {
    await generateMonthlyCommissionRecords(payload, month).catch(() => undefined)
  }

  const [recordsRes, payoutsRes] = await Promise.all([
    (payload as any).find({
      collection: 'monthly-commission-records',
      where: { periodMonth: { equals: month } },
      limit: 1000,
      depth: 1,
      overrideAccess: true,
    }),
    (payload as any).find({
      collection: 'teacher-payouts',
      where: { month: { equals: month } },
      limit: 1000,
      depth: 0,
      overrideAccess: true,
    }),
  ])

  const paidByAlloc = new Map<number, number>()
  for (const po of payoutsRes.docs as Record<string, any>[]) {
    if (po.status && po.status !== 'paid') continue
    const aid = Number(extractRelationId(po.allocation))
    paidByAlloc.set(aid, (paidByAlloc.get(aid) ?? 0) + toPaise(po.amount))
  }

  const teachersMap = new Map<
    number,
    {
      teacherId: number
      teacherName: string
      activeStudents: number
      activeAllocations: number
      parentFeePaise: number
      teacherPayablePaise: number
      commissionPaise: number
      paidPaise: number
      outstandingPaise: number
    }
  >()

  const allocationRows: Record<string, any>[] = []

  for (const r of recordsRes.docs as Record<string, any>[]) {
    const teacher = r.teacher && typeof r.teacher === 'object' ? r.teacher : null
    const student = r.student && typeof r.student === 'object' ? r.student : null
    const alloc = r.allocation && typeof r.allocation === 'object' ? r.allocation : null
    const tid = Number(teacher?.id ?? extractRelationId(r.teacher))
    const aid = Number(alloc?.id ?? extractRelationId(r.allocation))
    const paidPaise = Math.max(Number(r.paidAmountPaise || 0), paidByAlloc.get(aid) ?? 0)
    const outstandingPaise = Math.max(0, Number(r.teacherPayablePaise || 0) - paidPaise)

    allocationRows.push({
      id: r.id,
      allocationId: aid,
      periodMonth: r.periodMonth,
      studentId: student?.id ?? extractRelationId(r.student),
      studentName: student?.name ?? 'Student',
      studentClass: student?.studentClass ?? null,
      teacherId: tid,
      teacherName: teacher?.name ?? 'Teacher',
      subject: alloc?.subject ?? null,
      allocationStatus: alloc?.status ?? null,
      activeDays: r.activeDays,
      totalDaysInMonth: r.totalDaysInMonth,
      prorationFactor: r.prorationFactor,
      parentFee: toRupees(r.parentFeePaise),
      teacherPayable: toRupees(r.teacherPayablePaise),
      commission: toRupees(r.commissionPaise),
      commissionPercent: r.commissionPercent,
      collectionMode: r.collectionMode,
      tuitionCollectionStatus: r.tuitionCollectionStatus,
      collectedAmount: toRupees(r.collectedAmountPaise),
      commissionStatus: r.commissionStatus,
      payoutStatus: paidPaise >= Number(r.teacherPayablePaise) && Number(r.teacherPayablePaise) > 0 ? 'paid' : r.payoutStatus,
      paidAmount: toRupees(paidPaise),
      outstandingPayable: toRupees(outstandingPaise),
    })

    const t = teachersMap.get(tid) ?? {
      teacherId: tid,
      teacherName: teacher?.name ?? `Teacher #${tid}`,
      activeStudents: 0,
      activeAllocations: 0,
      parentFeePaise: 0,
      teacherPayablePaise: 0,
      commissionPaise: 0,
      paidPaise: 0,
      outstandingPaise: 0,
    }
    t.activeStudents += 1
    t.activeAllocations += 1
    t.parentFeePaise += Number(r.parentFeePaise || 0)
    t.teacherPayablePaise += Number(r.teacherPayablePaise || 0)
    t.commissionPaise += Number(r.commissionPaise || 0)
    t.paidPaise += paidPaise
    t.outstandingPaise += outstandingPaise
    teachersMap.set(tid, t)
  }

  const teachers = [...teachersMap.values()].map((t) => ({
    teacherId: t.teacherId,
    teacherName: t.teacherName,
    activeStudents: t.activeStudents,
    activeAllocations: t.activeAllocations,
    parentMonthlyTuition: toRupees(t.parentFeePaise),
    agreedTeacherPayout: toRupees(t.teacherPayablePaise),
    wellfindCommission: toRupees(t.commissionPaise),
    commissionPercent: t.parentFeePaise > 0 ? Math.round((t.commissionPaise / t.parentFeePaise) * 10000) / 100 : 0,
    totalAccruedPayable: toRupees(t.teacherPayablePaise),
    totalPaid: toRupees(t.paidPaise),
    outstandingPayable: toRupees(t.outstandingPaise),
  }))

  const totalsPaise = [...teachersMap.values()].reduce(
    (acc, t) => ({
      parentTuition: acc.parentTuition + t.parentFeePaise,
      teacherPayable: acc.teacherPayable + t.teacherPayablePaise,
      commission: acc.commission + t.commissionPaise,
      paid: acc.paid + t.paidPaise,
      outstanding: acc.outstanding + t.outstandingPaise,
    }),
    { parentTuition: 0, teacherPayable: 0, commission: 0, paid: 0, outstanding: 0 },
  )

  return {
    month,
    totals: {
      teachersCount: teachers.length,
      allocationsCount: allocationRows.length,
      parentMonthlyTuition: toRupees(totalsPaise.parentTuition),
      teacherMonthlyPayable: toRupees(totalsPaise.teacherPayable),
      wellfindCommission: toRupees(totalsPaise.commission),
      totalPaid: toRupees(totalsPaise.paid),
      outstandingPayable: toRupees(totalsPaise.outstanding),
      avgCommissionPercent:
        totalsPaise.parentTuition > 0
          ? Math.round((totalsPaise.commission / totalsPaise.parentTuition) * 10000) / 100
          : 0,
    },
    teachers,
    allocations: allocationRows,
  }
}
