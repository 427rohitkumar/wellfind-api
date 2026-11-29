import { randomBytes } from 'crypto'
import type { Payload } from 'payload'
import { getPublicWebBaseUrl, type AuthUserRecord } from '@/lib/api'
import { extractRelationId, normalizePhoneNumber, parsePositiveIntId } from '@/lib/studentValidation'
import { ServiceError } from '@/services/studentService'
import { findTeacherProfileForUser } from '@/services/teacherAllocationService'

const ALLOWED_ALLOCATION_STATUSES = ['accepted', 'active', 'completed']

const bad = (field: string, message: string) => new ServiceError(message, 400, [{ field, message }])

async function loadAllocation(payload: Payload, id: number) {
  const a = (await (payload as any).findByID({
    collection: 'teacher-allocations',
    id,
    depth: 1,
    disableErrors: true,
    overrideAccess: true,
  })) as Record<string, any> | null
  if (!a) throw new ServiceError('Allocation not found.', 404)
  return a
}

async function assertAllocationAccess(payload: Payload, user: AuthUserRecord, allocationId: number) {
  const a = await loadAllocation(payload, allocationId)
  if (user.role === 'teacher') {
    const profile = await findTeacherProfileForUser(payload, user.id)
    if (!profile || extractRelationId(a.teacher) !== profile.id) {
      throw new ServiceError('Allocation not found.', 404)
    }
  }
  return a
}

function serializeFeedback(doc: Record<string, any>) {
  const s = doc.student && typeof doc.student === 'object' ? doc.student : null
  const t = doc.teacher && typeof doc.teacher === 'object' ? doc.teacher : null
  const a = doc.allocation && typeof doc.allocation === 'object' ? doc.allocation : null
  return {
    id: doc.id,
    allocationId: extractRelationId(doc.allocation),
    subject: a?.subject ?? null,
    student: s ? { id: s.id, name: s.name, studentClass: s.studentClass, locality: s.locality } : null,
    teacher: t ? { id: t.id, name: t.name } : null,
    rating: Number(doc.rating || 0),
    satisfied: doc.satisfied !== false,
    message: doc.message,
    submittedVia: doc.submittedVia || 'link',
    submittedAt: doc.submittedAt || doc.createdAt,
  }
}

/** Generate or reuse a unique feedback link for an allocation (usable by teacher or admin). */
export async function createFeedbackLink(
  payload: Payload,
  user: AuthUserRecord,
  allocationId: number,
  request?: Request,
) {
  const a = await assertAllocationAccess(payload, user, allocationId)
  if (!ALLOWED_ALLOCATION_STATUSES.includes(String(a.status))) {
    throw new ServiceError('Feedback link can be created only for accepted or active allocations.', 409)
  }

  let token = typeof a.feedbackToken === 'string' && a.feedbackToken.trim() ? a.feedbackToken.trim() : ''
  if (!token) {
    token = randomBytes(16).toString('hex')
    await (payload as any).update({
      collection: 'teacher-allocations',
      id: allocationId,
      data: { feedbackToken: token },
      overrideAccess: true,
    })
  }

  const s = typeof a.student === 'object' ? a.student : null
  const t = typeof a.teacher === 'object' ? a.teacher : null
  const feedbackUrl = `${getPublicWebBaseUrl(request)}/feedback/${token}`
  const studentName = s?.name ? String(s.name) : 'Student'
  const teacherName = t?.name ? String(t.name) : 'your tutor'
  const whatsappMessage = [
    `*Wellfind Academic - Tutor Feedback*`,
    ``,
    `Namaste,`,
    `Please share your quick feedback & rating for *${teacherName}* (${a.subject}) teaching *${studentName}* (${s?.studentClass || ''}).`,
    ``,
    `*Submit Feedback Here:*`,
    feedbackUrl,
    ``,
    `_Your honest feedback helps us maintain teaching quality._`,
  ].join('\n')

  const phoneDigits = String(s?.phoneNumber || '').replace(/\D/g, '')
  const waPhone = phoneDigits.length === 10 ? `91${phoneDigits}` : phoneDigits.length >= 11 ? phoneDigits : ''
  const whatsappUrl = waPhone
    ? `https://wa.me/${waPhone}?text=${encodeURIComponent(whatsappMessage)}`
    : `https://wa.me/?text=${encodeURIComponent(whatsappMessage)}`

  return {
    feedbackToken: token,
    feedbackUrl,
    whatsappMessage,
    whatsappUrl,
  }
}

/** Public GET by feedback token: safe student + allocated teacher summary. */
export async function getPublicFeedbackByToken(payload: Payload, token: string) {
  const clean = token.trim()
  if (!/^[a-f0-9]{16,64}$/i.test(clean)) throw new ServiceError('Feedback link not found.', 404)
  const res = await (payload as any).find({
    collection: 'teacher-allocations',
    where: { feedbackToken: { equals: clean } },
    limit: 1,
    depth: 1,
    overrideAccess: true,
  })
  const a = res.docs?.[0] as Record<string, any> | undefined
  if (!a) throw new ServiceError('Feedback link not found or expired.', 404)

  const s = typeof a.student === 'object' ? a.student : null
  const t = typeof a.teacher === 'object' ? a.teacher : null
  return {
    allocationId: a.id,
    subject: a.subject,
    status: a.status,
    student: s ? { id: s.id, name: s.name, studentClass: s.studentClass, locality: s.locality } : null,
    teacher: t ? { name: t.name, primarySubject: t.primarySubject ?? null } : null,
  }
}

/** Public lookup by Student ID or registered Phone Number to identify student & allocated teachers. */
export async function lookupPublicFeedbackTargets(payload: Payload, body: Record<string, unknown>) {
  const rawStudentId = body.studentId !== undefined && body.studentId !== null ? String(body.studentId).trim() : ''
  const rawPhone = typeof body.phoneNumber === 'string' ? body.phoneNumber.trim() : ''

  if (!rawStudentId && !rawPhone) {
    throw bad('studentId', 'Enter your Student ID or registered phone number.')
  }

  let matchedStudents: Record<string, any>[] = []

  if (rawStudentId) {
    const sid = parsePositiveIntId(rawStudentId)
    if (!sid) throw bad('studentId', 'Student ID must be a positive number.')
    const doc = (await (payload as any).findByID({
      collection: 'students',
      id: sid,
      depth: 0,
      disableErrors: true,
      overrideAccess: true,
    })) as Record<string, any> | null
    if (doc) matchedStudents = [doc]
  } else {
    const digits = rawPhone.replace(/\D/g, '')
    if (digits.length < 7) throw bad('phoneNumber', 'Enter a valid phone number.')
    const last10 = digits.length >= 10 ? digits.slice(-10) : digits
    const normalized = normalizePhoneNumber(rawPhone)
    const res = await (payload as any).find({
      collection: 'students',
      where: {
        or: [
          { phoneNumber: { equals: rawPhone } },
          { phoneNumber: { equals: normalized } },
          { phoneNumber: { contains: last10 } },
        ],
      },
      limit: 5,
      depth: 0,
      overrideAccess: true,
    })
    matchedStudents = (res.docs || []) as Record<string, any>[]
  }

  if (matchedStudents.length === 0) {
    throw new ServiceError('No student found with that Student ID or phone number.', 404)
  }

  const out = []
  for (const s of matchedStudents) {
    const allocRes = await (payload as any).find({
      collection: 'teacher-allocations',
      where: {
        and: [
          { student: { equals: s.id } },
          { status: { in: ALLOWED_ALLOCATION_STATUSES } },
        ],
      },
      sort: '-allocatedAt',
      limit: 20,
      depth: 1,
      overrideAccess: true,
    })
    const allocs = (allocRes.docs || []) as Record<string, any>[]
    if (allocs.length > 0) {
      out.push({
        id: s.id,
        name: s.name,
        studentClass: s.studentClass,
        locality: s.locality,
        allocations: allocs.map((a) => {
          const t = typeof a.teacher === 'object' ? a.teacher : null
          return {
            allocationId: a.id,
            subject: a.subject,
            status: a.status,
            teacherName: t?.name ?? 'Assigned Tutor',
          }
        }),
      })
    }
  }

  if (out.length === 0) {
    throw new ServiceError('Student found, but no active or completed teacher allocation exists yet.', 404)
  }

  return { students: out }
}

/** Public submit of parent/student feedback via token link or lookup allocationId. */
export async function submitPublicFeedback(payload: Payload, body: Record<string, unknown>) {
  const token = typeof body.token === 'string' ? body.token.trim() : ''
  const allocationIdRaw = body.allocationId !== undefined && body.allocationId !== null ? String(body.allocationId).trim() : ''
  const ratingNum = typeof body.rating === 'number' ? body.rating : Number(body.rating)
  const message = typeof body.message === 'string' ? body.message.trim() : ''

  if (!Number.isInteger(ratingNum) || ratingNum < 1 || ratingNum > 5) {
    throw bad('rating', 'Please select a rating from 1 to 5.')
  }
  if (!message || message.length < 3 || message.length > 2000) {
    throw bad('message', 'Please write a short feedback message (3 to 2000 characters).')
  }

  let allocation: Record<string, any> | undefined
  let submittedVia: 'link' | 'lookup' = 'lookup'

  if (token) {
    if (!/^[a-f0-9]{16,64}$/i.test(token)) throw new ServiceError('Invalid feedback link.', 404)
    const res = await (payload as any).find({
      collection: 'teacher-allocations',
      where: { feedbackToken: { equals: token } },
      limit: 1,
      depth: 1,
      overrideAccess: true,
    })
    allocation = res.docs?.[0] as Record<string, any> | undefined
    submittedVia = 'link'
  } else if (allocationIdRaw) {
    const aid = parsePositiveIntId(allocationIdRaw)
    if (!aid) throw bad('allocationId', 'Invalid allocation selection.')
    allocation = await loadAllocation(payload, aid)
    submittedVia = 'lookup'
  } else {
    throw bad('allocationId', 'Please select a student and teacher allocation.')
  }

  if (!allocation || !ALLOWED_ALLOCATION_STATUSES.includes(String(allocation.status))) {
    throw new ServiceError('Teacher allocation not found or not active.', 404)
  }

  const studentId = extractRelationId(allocation.student)
  const teacherId = extractRelationId(allocation.teacher)
  if (!studentId || !teacherId) throw new ServiceError('Invalid allocation record.', 400)

  const satisfied = typeof body.satisfied === 'boolean' ? body.satisfied : ratingNum >= 3
  const now = new Date().toISOString()

  const created = await (payload as any).create({
    collection: 'teacher-feedbacks',
    data: {
      allocation: allocation.id,
      student: studentId,
      teacher: teacherId,
      rating: ratingNum,
      satisfied,
      message,
      submittedVia,
      submittedAt: now,
    },
    overrideAccess: true,
  })

  const s = typeof allocation.student === 'object' ? allocation.student : null
  const t = typeof allocation.teacher === 'object' ? allocation.teacher : null
  return {
    id: created.id,
    rating: ratingNum,
    satisfied,
    message,
    submittedAt: now,
    subject: allocation.subject,
    studentName: s?.name ?? 'Student',
    teacherName: t?.name ?? 'Tutor',
  }
}

/** Admin view of parent/student feedbacks (optionally filtered by teacherId or allocationId). */
export async function listAdminTeacherFeedbacks(
  payload: Payload,
  query: { teacherId?: number | null; allocationId?: number | null; limit?: number },
) {
  const and: any[] = []
  if (query.teacherId) and.push({ teacher: { equals: query.teacherId } })
  if (query.allocationId) and.push({ allocation: { equals: query.allocationId } })

  const res = await (payload as any).find({
    collection: 'teacher-feedbacks',
    ...(and.length ? { where: { and } } : {}),
    sort: '-submittedAt',
    limit: query.limit ?? 100,
    depth: 1,
    overrideAccess: true,
  })
  const docs = (res.docs || []).map(serializeFeedback)
  const totalCount = docs.length
  const averageRating = totalCount
    ? Math.round((docs.reduce((sum: number, d: any) => sum + d.rating, 0) / totalCount) * 10) / 10
    : null
  const unsatisfiedCount = docs.filter((d: any) => !d.satisfied || d.rating <= 2).length

  return { docs, summary: { totalCount, averageRating, unsatisfiedCount } }
}

/** Teacher or admin view of feedbacks for one allocation. */
export async function listAllocationFeedbacks(payload: Payload, user: AuthUserRecord, allocationId: number) {
  await assertAllocationAccess(payload, user, allocationId)
  const res = await (payload as any).find({
    collection: 'teacher-feedbacks',
    where: { allocation: { equals: allocationId } },
    sort: '-submittedAt',
    limit: 50,
    depth: 1,
    overrideAccess: true,
  })
  return { docs: (res.docs || []).map(serializeFeedback) }
}
