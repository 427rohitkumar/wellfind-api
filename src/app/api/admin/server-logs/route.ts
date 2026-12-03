import { apiError, apiSuccess, handleRouteError, requireSuperAdmin } from '@/lib/api'
import { getLiveLogs } from '@/lib/liveLogBuffer'

/**
 * GET /api/admin/server-logs
 * Returns live in-memory backend logs (no DB persistence) + runtime telemetry.
 * Strictly super_admin only.
 */
export async function GET(request: Request): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    if (auth.user.role !== 'super_admin') {
      return apiError('Only super_admin can view server logs.', 403)
    }

    const sp = new URL(request.url).searchParams
    const tail = Number(sp.get('tail') || 250)
    const level = sp.get('level') || 'all'
    const q = sp.get('q') || ''
    const order = sp.get('order') === 'asc' ? 'asc' : 'desc'
    const sinceId = sp.get('sinceId') ? Number(sp.get('sinceId')) : 0

    const data = getLiveLogs({ tail, level, q, order, sinceId })
    return apiSuccess(data, 'Live server logs fetched.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to fetch server logs.')
  }
}
