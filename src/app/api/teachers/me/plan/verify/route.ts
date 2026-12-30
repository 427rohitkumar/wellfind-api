import { getPayload } from 'payload'
import config from '@/payload.config'
import { extractRoles } from '@/lib/auth'
import { verifyTeacherPlanPayment } from '@/services/teacherPlanService'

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
    const result = await verifyTeacherPlanPayment(payload, user, {
      planType: String(body.planType ?? '6_months'),
      orderId: body.orderId,
      paymentId: body.paymentId,
      signature: body.signature,
    })
    return Response.json(result)
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to verify plan payment.'
    return Response.json({ error: message }, { status: 400 })
  }
}
