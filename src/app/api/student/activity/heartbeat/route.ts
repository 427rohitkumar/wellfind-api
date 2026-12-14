import { apiSuccess, handleRouteError, requireActiveUser } from '@/lib/api'
import { recordStudentHeartbeat, type HeartbeatInput } from '@/services/studentActivityService'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const auth = await requireActiveUser(request)
  if (!auth.ok) return auth.response

  try {
    const body = (await request.json().catch(() => ({}))) as HeartbeatInput
    const data = await recordStudentHeartbeat(auth.payload, auth.user as any, body)
    return apiSuccess(data, 'Activity recorded.')
  } catch (err) {
    return handleRouteError(err, 'Failed to record activity.')
  }
}
