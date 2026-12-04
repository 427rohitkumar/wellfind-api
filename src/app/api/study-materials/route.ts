import { handleRouteError } from '@/lib/api'
import {
  canManageClass,
  findPublishedSlotConflict,
  resolveStudyActor,
  serializeStudyMaterial,
  validateStudyPayload,
} from '@/services/studyMaterialService'

/**
 * GET /api/study-materials
 * Lists study materials with role-aware visibility:
 * - Super Admin & Content Manager: all materials (plus allocatedClasses metadata)
 * - Teacher: all published materials + their own drafts/pending_review/rejected items
 */
export async function GET(request: Request): Promise<Response> {
  try {
    const auth = await resolveStudyActor(request)
    if (!auth.ok) return auth.response
    const { actor } = auth

    const sp = new URL(request.url).searchParams
    const board = sp.get('board')?.trim() || ''
    const studentClass = sp.get('studentClass')?.trim() || ''
    const subject = sp.get('subject')?.trim() || ''
    const status = sp.get('status')?.trim() || ''
    const contentType = sp.get('contentType')?.trim() || ''
    const search = sp.get('search')?.trim() || ''
    const mine = sp.get('mine') === 'true'
    const page = Math.max(1, Number(sp.get('page') || 1))
    const limit = Math.min(200, Math.max(1, Number(sp.get('limit') || 100)))

    const andConditions: Record<string, any>[] = []

    if (actor.isTeacher) {
      if (mine) {
        andConditions.push({ createdBy: { equals: actor.userId } })
      } else {
        andConditions.push({
          or: [{ status: { equals: 'published' } }, { createdBy: { equals: actor.userId } }],
        })
      }
    } else if (mine) {
      andConditions.push({ createdBy: { equals: actor.userId } })
    }

    if (board) andConditions.push({ board: { equals: board } })
    if (studentClass) andConditions.push({ studentClass: { equals: studentClass } })
    if (subject) andConditions.push({ subject: { contains: subject } })
    if (status) andConditions.push({ status: { equals: status } })
    if (contentType) andConditions.push({ contentType: { equals: contentType } })
    if (search) {
      andConditions.push({
        or: [
          { title: { contains: search } },
          { subject: { contains: search } },
          { chapterTitle: { contains: search } },
          { summary: { contains: search } },
        ],
      })
    }

    const res = await (actor.payload as any).find({
      collection: 'study-materials',
      where: andConditions.length > 0 ? { and: andConditions } : {},
      sort: '-updatedAt',
      page,
      limit,
      depth: 0,
      overrideAccess: true,
    })

    return Response.json({
      docs: (res.docs || []).map((d: Record<string, any>) => serializeStudyMaterial(d, actor)),
      totalDocs: res.totalDocs ?? 0,
      totalPages: res.totalPages ?? 1,
      page: res.page ?? page,
      allocatedClasses: actor.allocatedClasses,
      canCreateAnyClass: actor.isSuperAdmin,
    })
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to load study materials.')
  }
}

/**
 * POST /api/study-materials
 * Creates a study material item:
 * - Super Admin: can create & publish for any class/board
 * - Content Manager: can create & publish within allocatedClasses (or all if unrestricted)
 * - Teacher: can create as draft or pending_review (cannot directly publish)
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const auth = await resolveStudyActor(request)
    if (!auth.ok) return auth.response
    const { actor } = auth

    let body: Record<string, any>
    try {
      body = await request.json()
    } catch {
      return Response.json({ error: 'Invalid JSON request body.' }, { status: 400 })
    }

    const validated = validateStudyPayload(body)
    if ('error' in validated) {
      return Response.json({ error: validated.error }, { status: 400 })
    }
    const { data } = validated

    if (actor.isContentManager && !canManageClass(actor, data.studentClass)) {
      return Response.json(
        {
          error: `You are allocated to manage classes: ${actor.allocatedClasses?.join(', ')}. Cannot create content for ${data.studentClass}.`,
        },
        { status: 403 },
      )
    }

    let finalStatus = data.status
    if (actor.isTeacher) {
      // Teachers can only save drafts or submit for review; never directly publish
      finalStatus = finalStatus === 'draft' ? 'draft' : 'pending_review'
    }

    if (finalStatus === 'published') {
      const conflict = await findPublishedSlotConflict(actor.payload, data.slotKey)
      if (conflict) {
        return Response.json(
          {
            error: `Published master content already exists for ${data.board} · ${data.studentClass} · ${data.subject} · "${data.chapterTitle}" (${data.contentType}). Edit the existing master item instead.`,
          },
          { status: 409 },
        )
      }
    }

    const actorName = String(actor.user.fullName || actor.user.email || 'Wellfind User')
    const nowIso = new Date().toISOString()

    const created = await (actor.payload as any).create({
      collection: 'study-materials',
      data: {
        ...data,
        status: finalStatus,
        createdBy: actor.userId,
        createdByName: actorName,
        createdByRole: actor.activeRole,
        ...(finalStatus === 'published'
          ? { reviewedBy: actor.userId, reviewedByName: actorName, reviewedAt: nowIso }
          : {}),
      },
      overrideAccess: true,
    })

    return Response.json(
      {
        message:
          finalStatus === 'published'
            ? 'Study material published.'
            : finalStatus === 'pending_review'
              ? 'Study material submitted for review.'
              : 'Study material saved as draft.',
        doc: serializeStudyMaterial(created, actor),
      },
      { status: 201 },
    )
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to create study material.')
  }
}
