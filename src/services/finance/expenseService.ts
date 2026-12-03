import type { Payload } from 'payload'
import type { AuthUserRecord } from '@/lib/api'
import { extractRelationId, parsePaginationParams } from '@/lib/studentValidation'
import { ServiceError } from '@/services/studentService'
import { toIstMonthKey } from './dates'
import { postLedgerEntry } from './ledgerService'
import { toPaise, toRupees } from './money'
import { writeFinancialAuditLog } from './settingsService'

export function serializeExpense(doc: Record<string, any>) {
  return {
    id: doc.id,
    title: doc.title,
    category: doc.category,
    subcategory: doc.subcategory,
    description: doc.description ?? null,
    amount: toRupees(doc.amountPaise),
    amountPaise: Number(doc.amountPaise || 0),
    paymentDate: doc.paymentDate ?? null,
    dueDate: doc.dueDate ?? null,
    paymentMethod: doc.paymentMethod,
    vendor: doc.vendor ?? null,
    invoiceNumber: doc.invoiceNumber ?? null,
    receiptUrl: doc.receiptUrl ?? null,
    isRecurring: Boolean(doc.isRecurring),
    recurrenceFrequency: doc.recurrenceFrequency,
    nextDueDate: doc.nextDueDate ?? null,
    parentScheduleId: extractRelationId(doc.parentSchedule),
    paymentStatus: doc.paymentStatus,
    createdById: extractRelationId(doc.createdBy),
    approvedById: extractRelationId(doc.approvedBy),
    approvedAt: doc.approvedAt ?? null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  }
}

function expenseTypeForCategory(category: string): string {
  const c = category.toLowerCase()
  if (c.includes('marketing')) return 'marketing_expense'
  if (c.includes('infra')) return 'server_expense'
  if (c.includes('app')) return 'application_expense'
  if (c.includes('oper')) return 'operational_expense'
  return 'other_expense'
}

export async function listExpenses(payload: Payload, sp: URLSearchParams) {
  const { page, limit } = parsePaginationParams(sp)
  const and: Record<string, any>[] = []

  const category = sp.get('category')
  if (category && category !== 'all') and.push({ category: { equals: category } })
  const status = sp.get('status')
  if (status && status !== 'all') and.push({ paymentStatus: { equals: status } })
  const freq = sp.get('recurrence')
  if (freq && freq !== 'all') and.push({ recurrenceFrequency: { equals: freq } })

  const from = sp.get('from')
  const to = sp.get('to')
  if (from && !Number.isNaN(Date.parse(from))) and.push({ createdAt: { greater_than_equal: from } })
  if (to && !Number.isNaN(Date.parse(to))) and.push({ createdAt: { less_than_equal: to } })

  const search = sp.get('search')?.trim()
  if (search) {
    and.push({
      or: [{ title: { contains: search } }, { vendor: { contains: search } }, { invoiceNumber: { contains: search } }],
    })
  }

  const res = await (payload as any).find({
    collection: 'business-expenses',
    where: and.length ? { and } : {},
    sort: '-createdAt',
    page,
    limit,
    depth: 0,
    overrideAccess: true,
  })

  // Summary across matching filter (without pagination)
  const allRes = await (payload as any).find({
    collection: 'business-expenses',
    where: and.length ? { and } : {},
    limit: 2000,
    depth: 0,
    overrideAccess: true,
  })

  let totalPaise = 0
  let paidPaise = 0
  let pendingPaise = 0
  let overduePaise = 0
  const byCategory = new Map<string, number>()
  const byMonth = new Map<string, number>()
  const nowMs = Date.now()

  for (const e of allRes.docs as Record<string, any>[]) {
    if (e.paymentStatus === 'cancelled') continue
    const amt = Number(e.amountPaise || 0)
    totalPaise += amt
    const effectiveStatus =
      e.paymentStatus === 'pending' && e.dueDate && new Date(e.dueDate).getTime() < nowMs ? 'overdue' : e.paymentStatus
    if (effectiveStatus === 'paid') paidPaise += amt
    else if (effectiveStatus === 'overdue') overduePaise += amt
    else pendingPaise += amt

    byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + amt)
    const mKey = toIstMonthKey(e.paymentDate || e.dueDate || e.createdAt)
    if (mKey) byMonth.set(mKey, (byMonth.get(mKey) ?? 0) + amt)
  }

  const categoryBreakdown = [...byCategory.entries()]
    .map(([cat, paise]) => ({ category: cat, amount: toRupees(paise), amountPaise: paise }))
    .sort((a, b) => b.amountPaise - a.amountPaise)

  const monthlyTrend = [...byMonth.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-12)
    .map(([month, paise]) => ({ month, amount: toRupees(paise) }))

  return {
    docs: (res.docs as Record<string, any>[]).map(serializeExpense),
    totalDocs: Number(res.totalDocs ?? 0),
    totalPages: Number(res.totalPages ?? 1),
    page: Number(res.page ?? page),
    limit: Number(res.limit ?? limit),
    hasNextPage: Boolean(res.hasNextPage),
    hasPrevPage: Boolean(res.hasPrevPage),
    summary: {
      totalExpenses: toRupees(totalPaise),
      paidExpenses: toRupees(paidPaise),
      pendingExpenses: toRupees(pendingPaise),
      overdueExpenses: toRupees(overduePaise),
      byCategory: categoryBreakdown,
      monthlyTrend,
    },
  }
}

export async function createExpense(payload: Payload, admin: AuthUserRecord, body: Record<string, unknown>) {
  const title = typeof body.title === 'string' ? body.title.trim() : ''
  const category = typeof body.category === 'string' ? body.category.trim() : ''
  const subcategory = typeof body.subcategory === 'string' ? body.subcategory.trim() : ''
  const amountNum = Number(body.amount)
  if (!title) throw new ServiceError('Expense title is required.', 400, [{ field: 'title', message: 'Required' }])
  if (!category) throw new ServiceError('Expense category is required.', 400, [{ field: 'category', message: 'Required' }])
  if (!subcategory) throw new ServiceError('Expense subcategory is required.', 400, [{ field: 'subcategory', message: 'Required' }])
  if (!Number.isFinite(amountNum) || amountNum < 0) throw new ServiceError('Valid amount is required.', 400, [{ field: 'amount', message: 'Invalid amount' }])

  const amountPaise = toPaise(amountNum)
  const isRecurring = Boolean(body.isRecurring)
  const recurrenceFrequency = isRecurring ? String(body.recurrenceFrequency || 'monthly') : 'one_time'
  const status = String(body.paymentStatus || 'pending')

  const created = await (payload as any).create({
    collection: 'business-expenses',
    data: {
      title: title.slice(0, 200),
      category: category.slice(0, 100),
      subcategory: subcategory.slice(0, 120),
      description: typeof body.description === 'string' ? body.description.trim().slice(0, 2000) : undefined,
      amountPaise,
      paymentDate: status === 'paid' ? body.paymentDate || new Date().toISOString() : body.paymentDate || undefined,
      dueDate: body.dueDate || undefined,
      paymentMethod: body.paymentMethod || 'bank_transfer',
      vendor: typeof body.vendor === 'string' ? body.vendor.trim().slice(0, 200) : undefined,
      invoiceNumber: typeof body.invoiceNumber === 'string' ? body.invoiceNumber.trim().slice(0, 120) : undefined,
      receiptUrl: typeof body.receiptUrl === 'string' ? body.receiptUrl.trim().slice(0, 500) : undefined,
      isRecurring,
      recurrenceFrequency,
      nextDueDate: isRecurring ? body.nextDueDate || body.dueDate || new Date().toISOString() : undefined,
      paymentStatus: status,
      createdBy: admin.id,
      ...(status === 'approved' || status === 'paid' ? { approvedBy: admin.id, approvedAt: new Date().toISOString() } : {}),
    },
    overrideAccess: true,
  })

  if (status === 'paid') {
    await postExpenseLedger(payload, created, admin)
  }

  await writeFinancialAuditLog(payload, {
    action: 'expense_created',
    entityType: 'business-expenses',
    entityId: created.id,
    actorId: admin.id,
    after: { title, category, amountPaise, paymentStatus: status },
  })

  return serializeExpense(created)
}

async function postExpenseLedger(payload: Payload, exp: Record<string, any>, admin: AuthUserRecord) {
  const amt = Number(exp.amountPaise || 0)
  await postLedgerEntry(payload, {
    idempotencyKey: `EXP:${exp.id}`,
    transactionDate: exp.paymentDate || new Date().toISOString(),
    transactionType: expenseTypeForCategory(String(exp.category)),
    financialCategory: 'operating_expense',
    sourceModule: 'expenses',
    collectionMode: 'platform',
    debitAccountCode: 'EXP_OPERATING',
    creditAccountCode: 'BANK_MAIN',
    grossAmountPaise: amt,
    directCostPaise: 0,
    netAmountPaise: -amt,
    paymentMethod: exp.paymentMethod || 'bank_transfer',
    paymentStatus: 'settled',
    referenceId: exp.invoiceNumber || `EXP-${exp.id}`,
    description: `${exp.title} (${exp.category} / ${exp.subcategory})`,
    expenseId: exp.id,
    createdById: admin.id,
  })
}

export async function updateExpense(payload: Payload, id: number, admin: AuthUserRecord, body: Record<string, unknown>) {
  const existing = (await (payload as any).findByID({
    collection: 'business-expenses',
    id,
    depth: 0,
    disableErrors: true,
    overrideAccess: true,
  })) as Record<string, any> | null
  if (!existing) throw new ServiceError('Expense not found.', 404)

  const patch: Record<string, unknown> = {}
  if (typeof body.title === 'string' && body.title.trim()) patch.title = body.title.trim().slice(0, 200)
  if (typeof body.category === 'string' && body.category.trim()) patch.category = body.category.trim().slice(0, 100)
  if (typeof body.subcategory === 'string' && body.subcategory.trim()) patch.subcategory = body.subcategory.trim().slice(0, 120)
  if (typeof body.description === 'string') patch.description = body.description.trim().slice(0, 2000)
  if (body.amount !== undefined) {
    const amt = Number(body.amount)
    if (!Number.isFinite(amt) || amt < 0) throw new ServiceError('Invalid amount.', 400)
    patch.amountPaise = toPaise(amt)
  }
  if (body.dueDate !== undefined) patch.dueDate = body.dueDate || null
  if (body.paymentMethod !== undefined) patch.paymentMethod = body.paymentMethod
  if (body.vendor !== undefined) patch.vendor = typeof body.vendor === 'string' ? body.vendor.trim() : null
  if (body.invoiceNumber !== undefined) patch.invoiceNumber = typeof body.invoiceNumber === 'string' ? body.invoiceNumber.trim() : null
  if (body.receiptUrl !== undefined) patch.receiptUrl = typeof body.receiptUrl === 'string' ? body.receiptUrl.trim() : null

  const nextStatus = typeof body.paymentStatus === 'string' ? body.paymentStatus : existing.paymentStatus
  if (nextStatus !== existing.paymentStatus) {
    patch.paymentStatus = nextStatus
    if (nextStatus === 'approved' || nextStatus === 'paid') {
      patch.approvedBy = admin.id
      patch.approvedAt = new Date().toISOString()
    }
    if (nextStatus === 'paid') {
      patch.paymentDate = body.paymentDate || new Date().toISOString()
    }
  }

  const updated = (await (payload as any).update({
    collection: 'business-expenses',
    id,
    data: patch,
    overrideAccess: true,
  })) as Record<string, any>

  if (existing.paymentStatus !== 'paid' && updated.paymentStatus === 'paid') {
    await postExpenseLedger(payload, updated, admin)
  }

  await writeFinancialAuditLog(payload, {
    action: 'expense_updated',
    entityType: 'business-expenses',
    entityId: id,
    actorId: admin.id,
    before: { paymentStatus: existing.paymentStatus, amountPaise: existing.amountPaise },
    after: { paymentStatus: updated.paymentStatus, amountPaise: updated.amountPaise },
  })

  return serializeExpense(updated)
}

/**
 * Materializes scheduled recurring expense obligations without creating duplicate paid entries.
 */
export async function generateRecurringExpenses(payload: Payload, admin: AuthUserRecord | null = null) {
  const templates = await (payload as any).find({
    collection: 'business-expenses',
    where: { and: [{ isRecurring: { equals: true } }, { parentSchedule: { exists: false } }, { paymentStatus: { not_equals: 'cancelled' } }] },
    limit: 200,
    depth: 0,
    overrideAccess: true,
  })

  const now = new Date()
  let generated = 0

  for (const tpl of templates.docs as Record<string, any>[]) {
    if (tpl.recurrenceFrequency === 'one_time') continue
    const due = tpl.nextDueDate ? new Date(tpl.nextDueDate) : null
    if (!due || Number.isNaN(due.getTime()) || due > now) continue

    const periodKey = toIstMonthKey(due)
    const occurrenceKey = `REC:${tpl.id}:${periodKey}`
    const dup = await (payload as any).find({
      collection: 'business-expenses',
      where: { occurrenceKey: { equals: occurrenceKey } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    if (dup.docs.length === 0) {
      await (payload as any).create({
        collection: 'business-expenses',
        data: {
          title: `${tpl.title} (${periodKey})`,
          category: tpl.category,
          subcategory: tpl.subcategory,
          description: tpl.description,
          amountPaise: tpl.amountPaise,
          dueDate: due.toISOString(),
          paymentMethod: tpl.paymentMethod,
          vendor: tpl.vendor,
          isRecurring: false,
          recurrenceFrequency: 'one_time',
          parentSchedule: tpl.id,
          occurrenceKey,
          paymentStatus: 'pending',
          createdBy: admin?.id ?? extractRelationId(tpl.createdBy),
        },
        overrideAccess: true,
      })
      generated += 1
    }

    const nextDue = new Date(due)
    if (tpl.recurrenceFrequency === 'monthly') nextDue.setUTCMonth(nextDue.getUTCMonth() + 1)
    else if (tpl.recurrenceFrequency === 'quarterly') nextDue.setUTCMonth(nextDue.getUTCMonth() + 3)
    else if (tpl.recurrenceFrequency === 'annual') nextDue.setUTCFullYear(nextDue.getUTCFullYear() + 1)

    await (payload as any).update({
      collection: 'business-expenses',
      id: tpl.id,
      data: { nextDueDate: nextDue.toISOString() },
      overrideAccess: true,
    })
  }

  return { generated }
}

export async function deleteExpense(payload: Payload, id: number, admin: AuthUserRecord) {
  const existing = (await (payload as any).findByID({
    collection: 'business-expenses',
    id,
    depth: 0,
    disableErrors: true,
    overrideAccess: true,
  })) as Record<string, any> | null
  if (!existing) throw new ServiceError('Expense not found.', 404)

  // Remove any linked ledger transaction for this expense
  const txns = await (payload as any).find({
    collection: 'financial-transactions',
    where: {
      or: [{ idempotencyKey: { equals: `EXP:${id}` } }, { expense: { equals: id } }],
    },
    limit: 50,
    depth: 0,
    overrideAccess: true,
  })
  for (const t of txns.docs || []) {
    await (payload as any).delete({ collection: 'financial-transactions', id: t.id, overrideAccess: true }).catch(() => undefined)
  }

  await (payload as any).delete({
    collection: 'business-expenses',
    id,
    overrideAccess: true,
  })

  await writeFinancialAuditLog(payload, {
    action: 'expense_deleted',
    entityType: 'business-expenses',
    entityId: id,
    actorId: admin.id,
    before: { title: existing.title, amountPaise: existing.amountPaise, paymentStatus: existing.paymentStatus },
  })

  return { deleted: true, id }
}
