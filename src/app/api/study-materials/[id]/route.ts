import { handleRouteError } from '@/lib/api'
import {
  canManageClass,
  extractRelationId,
  findPublishedSlotConflict,
  resolveStudyActor,
  serializeStudyMaterial,
  validateStudyPayload,
} from '@/services/studyMaterialService'

/** PATCH /api/study-materials/[id] — Edit, submit for review, approve/publish, or reject. */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const auth = await resolveStudyActor(request)
    if (!auth.ok) return auth.response
    const { actor } = auth

    const { id } = await params
    const docId = Number(id)
    if (!Number.isFinite(docId) || docId <= 0) {
      return Response.json({ error: 'Invalid study material ID.' }, { status: 400 })
    }

    const existing = await (actor.payload as any).findByID({
      collection: 'study-materials',
      id: docId,
      depth: 0,
      overrideAccess: true,
    })
    if (!existing) {
      return Response.json({ error: 'Study material not found.' }, { status: 404 })
    }

    let body: Record<string, any>
    try {
      body = await request.json()
    } catch {
      return Response.json({ error: 'Invalid JSON request body.' }, { status: 400 })
    }

    const creatorId = extractRelationId(existing.createdBy)
    const isOwner = creatorId !== null && Number(creatorId) === actor.userId
    const existingStatus = String(existing.status || 'draft')

    if (actor.isTeacher) {
      if (!isOwner) {
        return Response.json({ error: 'You can only edit your own study material submissions.' }, { status: 403 })
      }
      if (existingStatus !== 'draft' && existingStatus !== 'rejected') {
        return Response.json(
          { error: 'Only draft or rejected materials can be edited by teachers.' },
          { status: 403 },
        )
      }
    } else if (actor.isContentManager) {
      if (!canManageClass(actor, String(existing.studentClass || ''))) {
        return Response.json(
          { error: `Class ${existing.studentClass} is outside your allocated classes.` },
          { status: 403 },
        )
      }
    }

    const action = typeof body.action === 'string' ? body.action.trim() : ''
    const merged = {
      title: body.title ?? existing.title,
      board: body.board ?? existing.board,
      studentClass: body.studentClass ?? existing.studentClass,
      subject: body.subject ?? existing.subject,
      chapterNumber: body.chapterNumber !== undefined ? body.chapterNumber : existing.chapterNumber,
      chapterTitle: body.chapterTitle ?? existing.chapterTitle,
      contentType: body.contentType ?? existing.contentType,
      summary: body.summary !== undefined ? body.summary : existing.summary,
      body: body.body !== undefined ? body.body : existing.body,
      attachmentUrl: body.attachmentUrl !== undefined ? body.attachmentUrl : existing.attachmentUrl,
      status: body.status ?? existing.status,
    }

    const validated = validateStudyPayload(merged)
    if ('error' in validated) {
      return Response.json({ error: validated.error }, { status: 400 })
    }
    const { data } = validated

    if (actor.isContentManager && !canManageClass(actor, data.studentClass)) {
      return Response.json(
        { error: `Class ${data.studentClass} is outside your allocated classes.` },
        { status: 403 },
      )
    }

    let nextStatus = data.status
    if (action === 'submit') nextStatus = 'pending_review'
    else if (action === 'publish' || action === 'approve') nextStatus = 'published'
    else if (action === 'reject') nextStatus = 'rejected'
    else if (action === 'draft') nextStatus = 'draft'

    if (actor.isTeacher && (nextStatus === 'published' || action === 'approve' || action === 'reject')) {
      return Response.json({ error: 'Only Content Managers or Super Admin can approve or reject content.' }, { status: 403 })
    }

    if (nextStatus === 'rejected') {
      const reason = typeof body.rejectionReason === 'string' ? body.rejectionReason.trim() : ''
      if (!reason) {
        return Response.json({ error: 'Rejection reason is required.' }, { status: 400 })
      }
    }

    if (nextStatus === 'published') {
      const conflict = await findPublishedSlotConflict(actor.payload, data.slotKey, docId)
      if (conflict) {
        return Response.json(
          {
            error: `Published master content already exists for ${data.board} · ${data.studentClass} · ${data.subject} · "${data.chapterTitle}" (${data.contentType}).`,
          },
          { status: 409 },
        )
      }
    }

    const actorName = String(actor.user.fullName || actor.user.email || 'Wellfind Reviewer')
    const nowIso = new Date().toISOString()

    const updated = await (actor.payload as any).update({
      collection: 'study-materials',
      id: docId,
      data: {
        ...data,
        status: nextStatus,
        ...(nextStatus === 'published'
          ? {
              reviewedBy: actor.userId,
              reviewedByName: actorName,
              reviewedAt: nowIso,
              rejectionReason: null,
            }
          : nextStatus === 'rejected'
            ? {
                reviewedBy: actor.userId,
                reviewedByName: actorName,
                reviewedAt: nowIso,
                rejectionReason: String(body.rejectionReason || '').trim(),
              }
            : nextStatus === 'pending_review'
              ? { rejectionReason: null }
              : {}),
      },
      overrideAccess: true,
    })

    return Response.json({
      message: 'Study material updated.',
      doc: serializeStudyMaterial(updated, actor),
    })
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to update study material.')
  }
}

/** DELETE /api/study-materials/[id] */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const auth = await resolveStudyActor(request)
    if (!auth.ok) return auth.response
    const { actor } = auth

    const { id } = await params
    const docId = Number(id)
    if (!Number.isFinite(docId) || docId <= 0) {
      return Response.json({ error: 'Invalid study material ID.' }, { status: 400 })
    }

    const existing = await (actor.payload as any).findByID({
      collection: 'study-materials',
      id: docId,
      depth: 0,
      overrideAccess: true,
    })
    if (!existing) {
      return Response.json({ error: 'Study material not found.' }, { status: 404 })
    }

    const creatorId = extractRelationId(existing.createdBy)
    const isOwner = creatorId !== null && Number(creatorId) === actor.userId
    const existingStatus = String(existing.status || 'draft')

    if (actor.isTeacher) {
      if (!isOwner || (existingStatus !== 'draft' && existingStatus !== 'rejected')) {
        return Response.json({ error: 'You can only delete your own draft or rejected items.' }, { status: 403 })
      }
    } else if (actor.isContentManager && !canManageClass(actor, String(existing.studentClass || ''))) {
      return Response.json(
        { error: `Class ${existing.studentClass} is outside your allocated classes.` },
        { status: 403 },
      )
    }

    await (actor.payload as any).delete({
      collection: 'study-materials',
      id: docId,
      overrideAccess: true,
    })

    return Response.json({ message: 'Study material deleted.' })
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to delete study material.')
  }
}
