import { apiSuccess, authorizeRouteWithId, handleRouteError, parseJsonObject } from '@/lib/api'
import { updateExpense } from '@/services/finance/expenseService'

type Ctx = { params: Promise<{ id: string }> }

export async function PATCH(request: Request, context: Ctx): Promise<Response> {
  try {
    const pre = await authorizeRouteWithId(request, context, { field: 'expenseId', label: 'expense' })
    if (!pre.ok) return pre.response
    const body = await parseJsonObject(request)
    if (!body.ok) return body.response
    const data = await updateExpense(pre.payload, pre.entityId, pre.user, body.data)
    return apiSuccess(data, 'Expense updated.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to update expense.')
  }
}
