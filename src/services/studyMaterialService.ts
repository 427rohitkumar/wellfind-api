import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import { can, resolveActiveRole, userAssignedRoles } from '@/lib/permissions'
import {
  STUDY_BOARDS,
  STUDY_CLASSES,
  STUDY_CONTENT_TYPES,
  STUDY_STATUSES,
} from '@/collections/StudyMaterials'

export interface StudyActor {
  payload: Payload
  user: Record<string, any>
  userId: number
  activeRole: string
  isSuperAdmin: boolean
  isContentManager: boolean
  isTeacher: boolean
  allocatedClasses: string[] | null
}

export function extractRelationId(rel: unknown): number | null {
  if (typeof rel === 'number' && Number.isFinite(rel)) return rel
  if (typeof rel === 'string' && /^\d+$/.test(rel)) return Number(rel)
  if (rel && typeof rel === 'object' && 'id' in rel) {
    const id = (rel as { id?: unknown }).id
    if (typeof id === 'number' && Number.isFinite(id)) return id
    if (typeof id === 'string' && /^\d+$/.test(id)) return Number(id)
  }
  return null
}

export function buildSlotKey(
  board: string,
  studentClass: string,
  subject: string,
  chapterTitle: string,
  contentType: string,
): string {
  const norm = (v: string) => v.trim().toLowerCase().replace(/\s+/g, ' ')
  return [
    norm(board),
    norm(studentClass),
    norm(subject),
    norm(chapterTitle),
    norm(contentType),
  ].join('::')
}

export function canManageClass(actor: StudyActor, studentClass: string): boolean {
  if (actor.isSuperAdmin) return true
  if (!actor.isContentManager) return false
  if (!actor.allocatedClasses || actor.allocatedClasses.length === 0) return true
  return actor.allocatedClasses.includes(studentClass)
}

export async function resolveStudyActor(
  request: Request,
): Promise<{ ok: true; actor: StudyActor } | { ok: false; response: Response }> {
  const payload = await getPayload({ config })
  const authResult: any = await (payload as any).auth({
    req: request as unknown as { headers: Headers },
    headers: request.headers,
  })
  const u = authResult?.user as Record<string, any> | undefined
  if (!u || u.status === 'blocked' || u.status === 'suspended') {
    return { ok: false, response: Response.json({ error: 'Authentication required.' }, { status: 401 }) }
  }

  const assigned = userAssignedRoles(u)
  const requestedRole = resolveActiveRole(u, request)
  const activeRole = requestedRole || String(u.role || assigned[0] || '')

  const isSuperAdmin = activeRole === 'super_admin' || (!requestedRole && assigned.includes('super_admin'))
  const isContentManager =
    !isSuperAdmin &&
    (activeRole === 'content_manager' || can(u, 'study_materials', 'write', requestedRole))
  const isTeacher =
    !isSuperAdmin &&
    !isContentManager &&
    (activeRole === 'teacher' || (!requestedRole && assigned.includes('teacher')))

  if (!isSuperAdmin && !isContentManager && !isTeacher) {
    return {
      ok: false,
      response: Response.json({ error: 'You do not have access to study materials.' }, { status: 403 }),
    }
  }

  const rawClasses = Array.isArray(u.contentClasses) ? u.contentClasses.filter((c): c is string => typeof c === 'string') : []
  const allocatedClasses = isContentManager && rawClasses.length > 0 ? rawClasses : null

  return {
    ok: true,
    actor: {
      payload,
      user: u,
      userId: Number(u.id),
      activeRole,
      isSuperAdmin,
      isContentManager,
      isTeacher,
      allocatedClasses,
    },
  }
}

export async function findPublishedSlotConflict(
  payload: Payload,
  slotKey: string,
  excludeId?: number,
): Promise<Record<string, any> | null> {
  const res = await (payload as any).find({
    collection: 'study-materials',
    where: {
      and: [
        { slotKey: { equals: slotKey } },
        { status: { equals: 'published' } },
        ...(excludeId ? [{ id: { not_equals: excludeId } }] : []),
      ],
    },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return res.docs?.[0] || null
}

export function serializeStudyMaterial(doc: Record<string, any>, actor: StudyActor) {
  const creatorId = extractRelationId(doc.createdBy)
  const isOwner = creatorId !== null && Number(creatorId) === actor.userId
  const classAllowed = canManageClass(actor, String(doc.studentClass || ''))
  const status = String(doc.status || 'draft')

  const canApprove = (actor.isSuperAdmin || (actor.isContentManager && classAllowed)) && status !== 'published'
  const canEdit =
    actor.isSuperAdmin ||
    (actor.isContentManager && classAllowed) ||
    (actor.isTeacher && isOwner && (status === 'draft' || status === 'rejected'))
  const canDelete =
    actor.isSuperAdmin ||
    (actor.isContentManager && classAllowed) ||
    (actor.isTeacher && isOwner && (status === 'draft' || status === 'rejected'))

  return {
    id: doc.id,
    title: doc.title,
    board: doc.board,
    studentClass: doc.studentClass,
    subject: doc.subject,
    chapterNumber: doc.chapterNumber ?? null,
    chapterTitle: doc.chapterTitle,
    contentType: doc.contentType,
    summary: doc.summary ?? '',
    body: doc.body ?? '',
    attachmentUrl: doc.attachmentUrl ?? '',
    status,
    slotKey: doc.slotKey ?? '',
    createdById: creatorId,
    createdByName: doc.createdByName || 'Wellfind Team',
    createdByRole: doc.createdByRole || '',
    reviewedByName: doc.reviewedByName ?? null,
    reviewedAt: doc.reviewedAt ?? null,
    rejectionReason: doc.rejectionReason ?? null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    canEdit,
    canApprove,
    canDelete,
  }
}

export function validateStudyPayload(body: Record<string, any>) {
  const title = typeof body.title === 'string' ? body.title.trim() : ''
  const board = typeof body.board === 'string' ? body.board.trim() : ''
  const studentClass = typeof body.studentClass === 'string' ? body.studentClass.trim() : ''
  const subject = typeof body.subject === 'string' ? body.subject.trim() : ''
  const chapterTitle = typeof body.chapterTitle === 'string' ? body.chapterTitle.trim() : ''
  const contentType = typeof body.contentType === 'string' ? body.contentType.trim() : 'Chapter Notes'
  const chapterNumber =
    body.chapterNumber !== undefined && body.chapterNumber !== null && body.chapterNumber !== ''
      ? Number(body.chapterNumber)
      : null

  if (!title) return { error: 'Title is required.' }
  if (!(STUDY_BOARDS as readonly string[]).includes(board)) return { error: 'Valid board is required.' }
  if (!(STUDY_CLASSES as readonly string[]).includes(studentClass)) return { error: 'Valid class is required.' }
  if (!subject) return { error: 'Subject is required.' }
  if (!chapterTitle) return { error: 'Chapter title is required.' }
  if (!(STUDY_CONTENT_TYPES as readonly string[]).includes(contentType)) {
    return { error: 'Valid content type is required.' }
  }
  if (chapterNumber !== null && (!Number.isFinite(chapterNumber) || chapterNumber < 1)) {
    return { error: 'Chapter number must be 1 or greater.' }
  }

  const rawStatus = typeof body.status === 'string' ? body.status.trim() : 'draft'
  const status = (STUDY_STATUSES as readonly string[]).includes(rawStatus) ? rawStatus : 'draft'

  return {
    data: {
      title,
      board,
      studentClass,
      subject,
      chapterNumber,
      chapterTitle,
      contentType,
      summary: typeof body.summary === 'string' ? body.summary.trim() : '',
      body: typeof body.body === 'string' ? body.body.trim() : '',
      attachmentUrl: typeof body.attachmentUrl === 'string' ? body.attachmentUrl.trim() : '',
      status,
      slotKey: buildSlotKey(board, studentClass, subject, chapterTitle, contentType),
    },
  }
}
