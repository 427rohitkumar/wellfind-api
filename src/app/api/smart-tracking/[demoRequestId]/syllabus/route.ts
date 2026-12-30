import { getPayload } from 'payload'
import config from '@/payload.config'
import { computeSyllabusSummary, requireSmartTrackingActiveAsync, verifyDemoRequestAccess } from '@/services/smartTrackingService'

export async function GET(
  request: Request,
  context: { params: Promise<{ demoRequestId: string }> },
): Promise<Response> {
  const { demoRequestId } = await context.params
  const payload = await getPayload({ config })
  const { user } = await payload.auth({ headers: request.headers })
  const access = await verifyDemoRequestAccess(payload, demoRequestId, user)
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status })

  const res = await (payload as any).find({
    collection: 'tuition-syllabus-items',
    where: { demoRequest: { equals: Number(access.data.demoRequest.id) } },
    sort: 'position',
    limit: 200,
    depth: 0,
    overrideAccess: true,
  })
  const items = res.docs ?? []
  return Response.json({ summary: computeSyllabusSummary(items), items })
}

export async function POST(
  request: Request,
  context: { params: Promise<{ demoRequestId: string }> },
): Promise<Response> {
  try {
    const { demoRequestId } = await context.params
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    const access = await verifyDemoRequestAccess(payload, demoRequestId, user)
    if (!access.ok) return Response.json({ error: access.error }, { status: access.status })

    const { demoRequest, role, teacherUserId, parentUserId, teacherProfile, requirement } = access.data
    const gate = await requireSmartTrackingActiveAsync(payload, access.data)
    if (gate) return gate
    if (role !== 'teacher' && role !== 'admin') {
      return Response.json({ error: 'Only the tutor can add syllabus chapters.' }, { status: 403 })
    }

    const body = (await request.json().catch(() => ({}))) as {
      board?: string
      studentClass?: string
      subject?: string
      chapterTitle?: string
      notes?: string
      position?: number
    }
    const chapterTitle = String(body.chapterTitle || '').trim()
    if (!chapterTitle) return Response.json({ error: 'Chapter title is required.' }, { status: 400 })

    const item = await (payload as any).create({
      collection: 'tuition-syllabus-items',
      data: {
        demoRequest: Number(demoRequest.id),
        teacherUser: teacherUserId,
        parentUser: parentUserId,
        board: String(body.board || requirement?.board || 'CBSE').slice(0, 40),
        studentClass: String(body.studentClass || requirement?.studentClass || '').slice(0, 40),
        subject: String(body.subject || teacherProfile?.primarySubject || 'General').slice(0, 80),
        chapterTitle: chapterTitle.slice(0, 200),
        status: 'not_started',
        progressPercent: 0,
        position: Number(body.position) || 1,
        ...(body.notes ? { notes: String(body.notes).slice(0, 500) } : {}),
      },
      overrideAccess: true,
    })

    return Response.json({ message: 'Chapter added.', item }, { status: 201 })
  } catch (err) {
    console.error('[smart-tracking/syllabus] POST error:', err)
    return Response.json({ error: 'Could not add chapter.' }, { status: 500 })
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ demoRequestId: string }> },
): Promise<Response> {
  try {
    const { demoRequestId } = await context.params
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    const access = await verifyDemoRequestAccess(payload, demoRequestId, user)
    if (!access.ok) return Response.json({ error: access.error }, { status: access.status })

    const gate = await requireSmartTrackingActiveAsync(payload, access.data)
    if (gate) return gate

    const body = (await request.json().catch(() => ({}))) as {
      itemId?: number
      status?: 'not_started' | 'in_progress' | 'completed'
      progressPercent?: number
      notes?: string
      teacherChecked?: boolean
      studentChecked?: boolean
    }
    if (!body.itemId) return Response.json({ error: 'itemId is required.' }, { status: 400 })

    const existing = await (payload as any)
      .findByID({ collection: 'tuition-syllabus-items', id: Number(body.itemId), depth: 0, overrideAccess: true })
      .catch(() => null)
    if (!existing || Number(existing.demoRequest) !== Number(access.data.demoRequest.id)) {
      return Response.json({ error: 'Chapter not found.' }, { status: 404 })
    }

    const role = access.data.role
    const nowIso = new Date().toISOString()

    // Parent / Student can ONLY toggle their own mutual revision tick (`studentChecked`)
    if (role === 'parent') {
      if (typeof body.studentChecked !== 'boolean') {
        return Response.json({ error: 'Students can only update their own check mark.' }, { status: 403 })
      }
      const updated = await (payload as any).update({
        collection: 'tuition-syllabus-items',
        id: Number(body.itemId),
        data: {
          studentChecked: body.studentChecked,
          studentCheckedAt: body.studentChecked ? nowIso : null,
        },
        overrideAccess: true,
      })
      return Response.json({ message: body.studentChecked ? 'Marked as revised!' : 'Unmarked.', item: updated })
    }

    if (role !== 'teacher' && role !== 'admin') {
      return Response.json({ error: 'Not allowed to update syllabus progress.' }, { status: 403 })
    }

    const hasTeacherTick = typeof body.teacherChecked === 'boolean'
    const status = hasTeacherTick
      ? (body.teacherChecked ? 'completed' : 'not_started')
      : (['not_started', 'in_progress', 'completed'].includes(String(body.status))
          ? body.status!
          : existing.status)
    const teacherChecked = hasTeacherTick ? body.teacherChecked! : status === 'completed'
    const progressPercent = status === 'completed'
      ? 100
      : status === 'not_started'
        ? 0
        : Math.min(99, Math.max(10, Number(body.progressPercent) || 50))

    const updated = await (payload as any).update({
      collection: 'tuition-syllabus-items',
      id: Number(body.itemId),
      data: {
        status,
        progressPercent,
        teacherChecked,
        teacherCheckedAt: teacherChecked ? (existing.teacherCheckedAt || nowIso) : null,
        completedAt: status === 'completed' ? nowIso : null,
        ...(body.notes !== undefined ? { notes: String(body.notes).slice(0, 500) } : {}),
      },
      overrideAccess: true,
    })

    return Response.json({ message: 'Progress updated.', item: updated })
  } catch (err) {
    console.error('[smart-tracking/syllabus] PATCH error:', err)
    return Response.json({ error: 'Could not update chapter.' }, { status: 500 })
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ demoRequestId: string }> },
): Promise<Response> {
  try {
    const { demoRequestId } = await context.params
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    const access = await verifyDemoRequestAccess(payload, demoRequestId, user)
    if (!access.ok) return Response.json({ error: access.error }, { status: access.status })

    const gate = await requireSmartTrackingActiveAsync(payload, access.data)
    if (gate) return gate
    if (access.data.role !== 'teacher' && access.data.role !== 'admin') {
      return Response.json({ error: 'Only the tutor can delete syllabus items.' }, { status: 403 })
    }

    const url = new URL(request.url)
    const itemIdRaw = url.searchParams.get('itemId')
    const subjectRaw = url.searchParams.get('subject')?.trim()
    const drId = Number(access.data.demoRequest.id)

    if (itemIdRaw && Number.isFinite(Number(itemIdRaw))) {
      const existing = await (payload as any)
        .findByID({ collection: 'tuition-syllabus-items', id: Number(itemIdRaw), depth: 0, overrideAccess: true })
        .catch(() => null)
      if (!existing || Number(existing.demoRequest) !== drId) {
        return Response.json({ error: 'Chapter not found.' }, { status: 404 })
      }
      await (payload as any).delete({ collection: 'tuition-syllabus-items', id: Number(itemIdRaw), overrideAccess: true })
      return Response.json({ message: 'Chapter deleted.' })
    }

    if (subjectRaw) {
      const found = await (payload as any).find({
        collection: 'tuition-syllabus-items',
        where: {
          and: [
            { demoRequest: { equals: drId } },
            { subject: { equals: subjectRaw } },
          ],
        },
        limit: 200,
        depth: 0,
        overrideAccess: true,
      })
      for (const doc of found.docs ?? []) {
        await (payload as any).delete({ collection: 'tuition-syllabus-items', id: doc.id, overrideAccess: true })
      }
      return Response.json({ message: `${subjectRaw} removed.` })
    }

    return Response.json({ error: 'itemId or subject query param required.' }, { status: 400 })
  } catch (err) {
    console.error('[smart-tracking/syllabus] DELETE error:', err)
    return Response.json({ error: 'Could not delete syllabus item.' }, { status: 500 })
  }
}
