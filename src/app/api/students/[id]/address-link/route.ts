import { apiError, apiSuccess, handleRouteError, requireSuperAdmin } from '@/lib/api'
import { parsePositiveIntId } from '@/lib/studentValidation'
import { createStudentAddressLink } from '@/services/studentService'

interface RouteContext {
  params: Promise<{ id: string }>
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response

    const { id } = await context.params
    const studentId = parsePositiveIntId(id)
    if (!studentId) return apiError('Invalid student id.', 400)

    return apiSuccess(await createStudentAddressLink(auth.payload, studentId, request), 'Address link generated.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to generate address link.')
  }
}
