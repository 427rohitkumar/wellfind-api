import { apiError, apiSuccess, handleRouteError, parseJsonObject, requireSuperAdmin } from '@/lib/api'
import { listTransactions, postLedgerEntry, postReversalEntry, serializeTransaction } from '@/services/finance/ledgerService'
import { toPaise } from '@/services/finance/money'

export async function GET(request: Request): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    const data = await listTransactions(auth.payload, new URL(request.url).searchParams)
    return apiSuccess(data, 'Transactions fetched.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to fetch transactions.')
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    const body = await parseJsonObject(request)
    if (!body.ok) return body.response

    const action = String(body.data.action || '')
    if (action === 'reverse') {
      const originalId = Number(body.data.transactionId)
      const reason = typeof body.data.reason === 'string' ? body.data.reason.trim() : ''
      if (!Number.isInteger(originalId) || originalId <= 0) return apiError('Valid transactionId is required.', 400)
      if (!reason) return apiError('Reversal reason is required.', 400)
      const rev = await postReversalEntry(auth.payload, originalId, auth.user, reason)
      return apiSuccess(rev, 'Reversal entry posted.', 201)
    }

    if (action === 'adjustment') {
      const amount = Number(body.data.amount)
      const description = typeof body.data.description === 'string' ? body.data.description.trim() : ''
      if (!Number.isFinite(amount) || amount === 0) return apiError('Non-zero amount is required.', 400)
      if (!description) return apiError('Description is required.', 400)
      const amtPaise = toPaise(amount)
      const txn = await postLedgerEntry(auth.payload, {
        idempotencyKey: `ADJ:${Date.now()}:${auth.user.id}`,
        transactionDate: typeof body.data.transactionDate === 'string' ? body.data.transactionDate : new Date().toISOString(),
        transactionType: 'adjustment',
        financialCategory: 'adjustment',
        sourceModule: 'manual',
        collectionMode: 'platform',
        grossAmountPaise: amtPaise,
        directCostPaise: 0,
        netAmountPaise: amtPaise,
        paymentMethod: typeof body.data.paymentMethod === 'string' ? body.data.paymentMethod : 'manual',
        paymentStatus: 'settled',
        referenceId: typeof body.data.referenceId === 'string' ? body.data.referenceId : undefined,
        description,
        createdById: auth.user.id,
      })
      return apiSuccess(serializeTransaction(txn), 'Adjustment entry posted.', 201)
    }

    return apiError('Invalid ledger action.', 400)
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to post ledger entry.')
  }
}
