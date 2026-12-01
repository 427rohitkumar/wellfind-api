import { apiSuccess, handleRouteError, parseJsonObject, requireSuperAdmin } from '@/lib/api'
import { createExpense, listExpenses } from '@/services/finance/expenseService'

export async function GET(request: Request): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    const data = await listExpenses(auth.payload, new URL(request.url).searchParams)
    return apiSuccess(data, 'Expenses fetched.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to fetch expenses.')
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    const body = await parseJsonObject(request)
    if (!body.ok) return body.response
    const data = await createExpense(auth.payload, auth.user, body.data)
    return apiSuccess(data, 'Expense created.', 201)
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to create expense.')
  }
}
