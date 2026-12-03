import { apiError, apiSuccess, handleRouteError, parseJsonObject, requireSuperAdmin } from '@/lib/api'
import { can } from '@/lib/permissions'

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    if (!can(auth.user, 'question_papers', 'read') && !can(auth.user, 'tests', 'read')) {
      return apiError('Forbidden', 403)
    }
    const { id } = await context.params
    const payload = auth.payload
    const doc = await (payload as any).findByID({
      collection: 'question-papers',
      id: Number(id),
      depth: 0,
      disableErrors: true,
      overrideAccess: true,
    })
    if (!doc) return apiError('Question paper not found.', 404)
    return apiSuccess({ doc }, 'Question paper loaded.')
  } catch (err) {
    return handleRouteError(err, 'Failed to load question paper.')
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    if (!can(auth.user, 'question_papers', 'write')) {
      return apiError('Forbidden', 403)
    }
    const { id } = await context.params
    const parsed = await parseJsonObject(request)
    if (!parsed.ok) return parsed.response
    const body = parsed.data

    const data: Record<string, unknown> = {}
    if (body.code !== undefined) data.code = String(body.code).trim().toUpperCase()
    if (body.title !== undefined) data.title = String(body.title).trim()
    if (body.studentClass !== undefined) data.studentClass = String(body.studentClass).trim()
    if (body.mode !== undefined) data.mode = body.mode
    if (body.status !== undefined) data.status = body.status
    if (body.durationMinutes !== undefined) data.durationMinutes = Math.max(5, Number(body.durationMinutes))
    if (body.totalMarks !== undefined) data.totalMarks = Math.max(1, Number(body.totalMarks))
    if (body.instructions !== undefined) data.instructions = String(body.instructions || '').trim()
    if (body.sections !== undefined) data.sections = body.sections

    const payload = auth.payload
    const doc = await (payload as any).update({
      collection: 'question-papers',
      id: Number(id),
      data,
      overrideAccess: true,
    })
    return apiSuccess({ doc }, 'Question paper updated.')
  } catch (err) {
    return handleRouteError(err, 'Failed to update question paper.')
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    if (!can(auth.user, 'question_papers', 'write')) {
      return apiError('Forbidden', 403)
    }
    const { id } = await context.params
    const payload = auth.payload
    await (payload as any).delete({
      collection: 'question-papers',
      id: Number(id),
      overrideAccess: true,
    })
    return apiSuccess({ deleted: true }, 'Question paper deleted.')
  } catch (err) {
    return handleRouteError(err, 'Failed to delete question paper.')
  }
}
