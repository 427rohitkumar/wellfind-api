import { apiError, apiSuccess, handleRouteError, parseJsonObject, requireSuperAdmin } from '@/lib/api'
import { can } from '@/lib/permissions'
import { assertNotInLibrary, inLibrary } from '@/services/paperLibraryService'
import { paperInstructions, paperMeta, sanitizeSections, withTeachers } from '@/services/questionPaperService'
import { ServiceError } from '@/services/studentService'
import { checkSyllabus } from '@/services/syllabusService'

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
    return apiSuccess({ doc: (await withTeachers(payload, [doc]))[0] }, 'Question paper loaded.')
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
    if (body.durationMinutes !== undefined) data.durationMinutes = Math.max(5, Number(body.durationMinutes))
    if (body.totalMarks !== undefined) data.totalMarks = Math.max(1, Number(body.totalMarks))
    if (body.instructions !== undefined) data.instructions = paperInstructions(body.instructions)

    const payload = auth.payload
    const existing = await (payload as any).findByID({ collection: 'question-papers', id: Number(id), depth: 0, disableErrors: true, overrideAccess: true })
    if (!existing) return apiError('Question paper not found.', 404)
    const meta = paperMeta(body, existing)
    Object.assign(data, meta)
    if (body.sections !== undefined) data.sections = sanitizeSections(body.sections, meta.testCategory)
    if (body.status !== undefined && body.status !== existing.status) {
      if (!['draft', 'published', 'archived'].includes(String(body.status))) return apiError('Use Approve or Send back to review a paper.', 400)
      data.status = body.status
      if (existing.status === 'pending_review' && body.status === 'published') Object.assign(data, { reviewedBy: auth.user.id, reviewedAt: new Date().toISOString() })
    }

    const next: Record<string, any> = { ...existing, ...data }
    const published = next.status === 'published'
    const contentChanged = ['sections', 'chapters', 'board', 'studentClass', 'subject', 'testType', 'testCategory'].some((k) => body[k] !== undefined)
    const publishing = published && existing.status !== 'published'
    if (publishing || contentChanged) await checkSyllabus(payload, next, published)
    if ((publishing || (published && body.sections !== undefined)) && inLibrary(next)) await assertNotInLibrary(payload, next)

    const doc = await (payload as any).update({
      collection: 'question-papers',
      id: Number(id),
      data,
      overrideAccess: true,
    })
    return apiSuccess({ doc }, 'Question paper updated.')
  } catch (err) {
    if (err instanceof ServiceError) return apiError(err.message, err.status)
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
