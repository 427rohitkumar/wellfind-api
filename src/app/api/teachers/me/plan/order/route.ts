import { getPayload } from 'payload'
import config from '@/payload.config'
import { extractRoles } from '@/lib/auth'
import { createTeacherPlanOrder } from '@/services/teacherPlanService'

export async function OPTIONS(): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With',
    },
  })
}

export async function POST(request: Request): Promise<Response> {
  try {
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    if (!user) return Response.json({ error: 'Authentication required.' }, { status: 401 })

    const roles = extractRoles((user as any).roles, (user as any).role)
    if (!roles.includes('teacher') && !roles.includes('super_admin')) {
      return Response.json({ error: 'Teacher access required.' }, { status: 403 })
    }

    const body = await request.json().catch(() => ({}))
    const order = await createTeacherPlanOrder(payload, user, String(body.planType ?? '6_months'))
    return Response.json(order)
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to create plan order.'
    return Response.json({ error: message }, { status: 400 })
  }
}
