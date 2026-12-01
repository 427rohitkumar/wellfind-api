import { apiSuccess, handleRouteError, requireSuperAdmin } from '@/lib/api'
import { generateRecurringExpenses } from '@/services/finance/expenseService'

export async function POST(request: Request): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    const data = await generateRecurringExpenses(auth.payload, auth.user)
    return apiSuccess(data, 'Recurring expenses processed.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to process recurring expenses.')
  }
}
