import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import type { Payload } from 'payload'
import { isCloudinaryConfigured, privateRawFile } from '@/lib/cloudinaryAdapter'
import { isPrintableOnCertificate, renderCertificatePdf } from '@/lib/certificatePdf'
import { ServiceError } from '@/services/studentService'

/**
 * Course completion certificates.
 * Finishing a course only makes an enrollment eligible; a certificate exists only after staff with
 * `courses` write access approve it.
 */

type Doc = Record<string, any>
type Actor = { id: number; email?: string; name?: string | null }

const api = (payload: Payload) => payload as any
const relId = (value: unknown): number | null =>
  value && typeof value === 'object' ? Number((value as Doc).id) : value ? Number(value) : null

// No 0/O or 1/I/L: the ID may be typed by hand. 16 symbols out of 31 is about 79 random bits.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
export const CERTIFICATE_ID_PATTERN = /^WF-[2-9A-HJKMNP-Z]{4}(-[2-9A-HJKMNP-Z]{4}){3}$/

function newCertificateId(): string {
  let out = ''
  while (out.length < 16) {
    for (const byte of randomBytes(24)) {
      // Skip the top of the byte range so every symbol is equally likely.
      if (byte < 248 && out.length < 16) out += ALPHABET[byte % ALPHABET.length]
    }
  }
  return `WF-${out.match(/.{4}/g)!.join('-')}`
}

export interface Eligibility {
  applicable: boolean
  eligible: boolean
  quizScore: number | null
  reasons: string[]
}

export function checkEligibility(enrollment: Doc, course: Doc | null): Eligibility {
  const attempted = Number(enrollment.quizAttemptedCount || 0)
  const quizScore = attempted > 0 ? Math.round((Number(enrollment.quizCorrectCount || 0) / attempted) * 100) : null
  if (!course || course.certificateIncluded === false) {
    return { applicable: false, eligible: false, quizScore, reasons: ['This course does not include a certificate.'] }
  }

  const reasons: string[] = []
  if (enrollment.paymentStatus !== 'paid') reasons.push('Payment is not confirmed.')
  if (enrollment.status === 'cancelled') reasons.push('Enrollment is cancelled.')
  const percent = Number(enrollment.completionPercent || 0)
  if (Number(enrollment.totalLessonsCount || 0) === 0 || percent < 100 || !enrollment.completedAt) {
    reasons.push(`Course is ${percent}% complete.`)
  }
  const minScore = Number(course.certificateMinQuizScore || 0)
  if (minScore > 0 && (quizScore ?? 0) < minScore) {
    reasons.push(`Quiz score must be at least ${minScore}% (now ${quizScore ?? 0}%).`)
  }
  return { applicable: true, eligible: reasons.length === 0, quizScore, reasons }
}

export function serializeCertificate(doc: Doc) {
  return {
    id: doc.id,
    certificateId: doc.certificateId,
    enrollmentId: relId(doc.enrollment),
    courseId: relId(doc.course),
    studentName: doc.studentName,
    courseName: doc.courseName,
    completionDate: doc.completionDate,
    issueDate: doc.issueDate,
    signatoryName: doc.signatoryName,
    signatoryDesignation: doc.signatoryDesignation,
    verificationUrl: doc.verificationUrl,
    status: doc.status,
    revokedAt: doc.revokedAt || null,
    revocationReason: doc.revocationReason || null,
  }
}

const historyEntry = (action: 'issued' | 'revoked', actor: Actor, note?: string) => ({
  action,
  at: new Date().toISOString(),
  byId: actor.id,
  by: actor.name || actor.email || `User ${actor.id}`,
  ...(note ? { note } : {}),
})

// ---------------------------------------------------------------- settings

export async function getCertificateSettings(payload: Payload) {
  const doc = await api(payload).findGlobal({ slug: 'certificate-settings', depth: 0, overrideAccess: true })
  return {
    signatoryName: String(doc?.signatoryName || ''),
    signatoryDesignation: String(doc?.signatoryDesignation || ''),
  }
}

export async function saveCertificateSettings(payload: Payload, input: Doc) {
  const signatoryName = String(input.signatoryName || '').trim()
  const signatoryDesignation = String(input.signatoryDesignation || '').trim()
  if (!signatoryName || !signatoryDesignation) {
    throw new ServiceError('Signatory name and designation are required.', 400)
  }
  if (signatoryName.length > 80 || signatoryDesignation.length > 80) {
    throw new ServiceError('Signatory name and designation must be 80 characters or fewer.', 400)
  }
  if (!(await isPrintableOnCertificate(`${signatoryName} ${signatoryDesignation}`))) {
    throw new ServiceError('Use English (Latin) letters for the signatory details.', 400)
  }
  await api(payload).updateGlobal({ slug: 'certificate-settings', data: { signatoryName, signatoryDesignation }, overrideAccess: true })
  return { signatoryName, signatoryDesignation }
}

// ---------------------------------------------------------------- PDF storage

async function storedPdf(doc: Doc): Promise<Buffer | null> {
  if (!doc.filename) return null
  try {
    if (isCloudinaryConfigured()) return await privateRawFile([doc.prefix, doc.filename].filter(Boolean).join('/'))
    return await readFile(path.join(process.cwd(), 'course-certificates', path.basename(doc.filename)))
  } catch {
    return null
  }
}

/** Renders the PDF from the certificate's own snapshot and saves it to file storage. */
async function renderAndStore(payload: Payload, doc: Doc): Promise<Buffer> {
  const pdf = await renderCertificatePdf(doc as any)
  try {
    await api(payload).update({
      collection: 'course-certificates',
      id: doc.id,
      data: {},
      file: { data: pdf, name: `${doc.certificateId}.pdf`, mimetype: 'application/pdf', size: pdf.length },
      overwriteExistingFiles: true,
      overrideAccess: true,
    })
  } catch (err) {
    // The certificate itself is valid; the file is built and stored again on the next download.
    console.error('[certificates] could not store PDF', doc.certificateId, err)
  }
  return pdf
}

async function certificatePdf(payload: Payload, doc: Doc) {
  const pdf = (await storedPdf(doc)) ?? (await renderAndStore(payload, doc))
  return { pdf, filename: `Wellfind-Certificate-${doc.certificateId}.pdf` }
}

// ---------------------------------------------------------------- approve / reject / revoke

async function findEnrollment(payload: Payload, enrollmentId: number) {
  const enrollment = await api(payload).findByID({ collection: 'course-enrollments', id: enrollmentId, depth: 1, overrideAccess: true, disableErrors: true })
  if (!enrollment) throw new ServiceError('Enrollment not found.', 404)
  return enrollment as Doc
}

async function findActive(payload: Payload, enrollmentId: number): Promise<Doc | null> {
  const res = await api(payload).find({ collection: 'course-certificates', where: { activeKey: { equals: String(enrollmentId) } }, limit: 1, depth: 0, overrideAccess: true })
  return res.docs[0] ?? null
}

/** Admin approval issues the certificate. Safe to call twice or concurrently: the same one is returned. */
export async function approveCertificate(
  payload: Payload,
  actor: Actor,
  enrollmentId: number,
  input: { studentName?: unknown },
  publicWebBaseUrl: string,
) {
  const enrollment = await findEnrollment(payload, enrollmentId)
  const existing = await findActive(payload, enrollmentId)
  if (existing) return { certificate: serializeCertificate(existing), alreadyIssued: true }

  const course = typeof enrollment.course === 'object' ? (enrollment.course as Doc | null) : null
  if (!course || course.certificateIncluded === false) {
    throw new ServiceError('This course does not include a certificate.', 422)
  }
  if (enrollment.paymentStatus !== 'paid') {
    throw new ServiceError('Payment is not confirmed for this enrollment.', 422)
  }
  if (enrollment.status === 'cancelled') {
    throw new ServiceError('Cannot issue a certificate for a cancelled enrollment.', 422)
  }

  const studentName = String(input.studentName || enrollment.studentName || '').replace(/\s+/g, ' ').trim()
  if (studentName.length < 2 || studentName.length > 80) {
    throw new ServiceError('Student name must be 2 to 80 characters.', 400)
  }
  if (!(await isPrintableOnCertificate(studentName))) {
    throw new ServiceError('Write the student name in English (Latin) letters.', 400)
  }
  const settings = await getCertificateSettings(payload)
  if (!settings.signatoryName || !settings.signatoryDesignation) {
    throw new ServiceError('Add the authorised signatory in Certificate Settings before approving.', 400)
  }

  const certificateId = newCertificateId()
  let created: Doc
  try {
    created = await api(payload).create({
      collection: 'course-certificates',
      data: {
        certificateId,
        activeKey: String(enrollmentId),
        enrollment: enrollmentId,
        course: course!.id,
        student: relId(enrollment.student),
        studentName,
        courseName: String(course!.title),
        completionDate: enrollment.completedAt || new Date().toISOString(),
        issueDate: new Date().toISOString(),
        ...settings,
        verificationUrl: `${publicWebBaseUrl}/verify/${certificateId}`,
        status: 'valid',
        issuedBy: actor.id,
        history: [historyEntry('issued', actor)],
      },
      overrideAccess: true,
    })
  } catch (err) {
    // A parallel approval took the unique activeKey first: return that certificate.
    const winner = await findActive(payload, enrollmentId)
    if (winner) return { certificate: serializeCertificate(winner), alreadyIssued: true }
    throw err
  }

  if (enrollment.certificateRejectedAt) {
    await api(payload).update({ collection: 'course-enrollments', id: enrollmentId, data: { certificateRejectedAt: null, certificateRejectionReason: null }, overrideAccess: true })
  }
  await renderAndStore(payload, created)
  return { certificate: serializeCertificate(created), alreadyIssued: false }
}

function requireReason(value: unknown): string {
  const reason = String(value || '').trim()
  if (reason.length < 5) throw new ServiceError('A reason of at least 5 characters is required.', 400)
  return reason.slice(0, 500)
}

/** Staff decide the student does not yet deserve the certificate. It can still be approved later. */
export async function rejectCertificate(payload: Payload, enrollmentId: number, input: { reason?: unknown }) {
  const reason = requireReason(input.reason)
  await findEnrollment(payload, enrollmentId)
  if (await findActive(payload, enrollmentId)) {
    throw new ServiceError('A certificate is already issued. Revoke it instead.', 409)
  }
  await api(payload).update({
    collection: 'course-enrollments',
    id: enrollmentId,
    data: { certificateRejectedAt: new Date().toISOString(), certificateRejectionReason: reason },
    overrideAccess: true,
  })
  return { enrollmentId, rejected: true }
}

async function findCertificate(payload: Payload, id: number) {
  const doc = await api(payload).findByID({ collection: 'course-certificates', id, depth: 0, overrideAccess: true, disableErrors: true })
  if (!doc) throw new ServiceError('Certificate not found.', 404)
  return doc as Doc
}

export async function revokeCertificate(payload: Payload, actor: Actor, id: number, input: { reason?: unknown }) {
  const reason = requireReason(input.reason)
  const doc = await findCertificate(payload, id)
  if (doc.status === 'revoked') throw new ServiceError('This certificate is already revoked.', 409)
  const updated = await api(payload).update({
    collection: 'course-certificates',
    id,
    data: {
      status: 'revoked',
      activeKey: null,
      revokedAt: new Date().toISOString(),
      revokedBy: actor.id,
      revocationReason: reason,
      history: [...(Array.isArray(doc.history) ? doc.history : []), historyEntry('revoked', actor, reason)],
    },
    overrideAccess: true,
  })
  return serializeCertificate(updated)
}

// ---------------------------------------------------------------- staff views

export async function listCertificates(payload: Payload, query: { q?: string | null; status?: string | null; page?: string | null }) {
  const and: Doc[] = []
  const q = query.q?.trim()
  if (q) and.push({ or: [{ studentName: { like: q } }, { courseName: { like: q } }, { certificateId: { like: q } }] })
  if (query.status === 'valid' || query.status === 'revoked') and.push({ status: { equals: query.status } })
  const res = await api(payload).find({
    collection: 'course-certificates',
    where: and.length ? { and } : {},
    sort: '-issueDate',
    limit: 50,
    page: Math.max(1, Number(query.page) || 1),
    depth: 0,
    overrideAccess: true,
  })
  return {
    docs: (res.docs as Doc[]).map(serializeCertificate),
    totalDocs: res.totalDocs,
    totalPages: res.totalPages,
    page: res.page,
  }
}

export async function getCertificate(payload: Payload, id: number) {
  const doc = await findCertificate(payload, id)
  return { ...serializeCertificate(doc), history: Array.isArray(doc.history) ? doc.history : [] }
}

export async function getCertificateDownload(payload: Payload, id: number) {
  return certificatePdf(payload, await findCertificate(payload, id))
}

/** Every paid enrollment with where its certificate stands: the approval queue. */
export async function listCertificateReview(payload: Payload) {
  const [enrollments, certificates] = await Promise.all([
    api(payload).find({ collection: 'course-enrollments', where: { paymentStatus: { equals: 'paid' } }, limit: 5000, pagination: false, depth: 1, overrideAccess: true }),
    api(payload).find({ collection: 'course-certificates', limit: 5000, pagination: false, sort: 'createdAt', depth: 0, overrideAccess: true }),
  ])
  const latest = new Map<number, Doc>()
  for (const c of certificates.docs as Doc[]) {
    const key = relId(c.enrollment)
    if (key && (latest.get(key)?.status !== 'valid' || c.status === 'valid')) latest.set(key, c)
  }

  const docs = (enrollments.docs as Doc[]).map((e) => {
    const course = e.course && typeof e.course === 'object' ? (e.course as Doc) : null
    const eligibility = checkEligibility(e, course)
    const certificate = latest.get(Number(e.id))
    let state: 'issued' | 'not_applicable' | 'rejected' | 'revoked' | 'pending_approval' | 'in_progress'
    if (certificate?.status === 'valid') state = 'issued'
    else if (!eligibility.applicable) state = 'not_applicable'
    else if (e.certificateRejectedAt) state = 'rejected'
    else if (certificate) state = 'revoked'
    else state = eligibility.eligible ? 'pending_approval' : 'in_progress'
    return {
      enrollmentId: e.id,
      studentName: e.studentName,
      studentEmail: e.studentEmail,
      courseId: course?.id ?? relId(e.course),
      courseName: course?.title || 'Course',
      completionPercent: Number(e.completionPercent || 0),
      completedLessons: Number(e.completedLessonsCount || 0),
      totalLessons: Number(e.totalLessonsCount || 0),
      completedQuestions: Number(e.completedQuestionsCount || 0),
      totalQuestions: Number(e.totalQuestionsCount || 0),
      quizScore: eligibility.quizScore,
      completedAt: e.completedAt || null,
      eligible: eligibility.eligible,
      reasons: eligibility.reasons,
      state,
      rejectionReason: e.certificateRejectionReason || null,
      certificate: certificate ? serializeCertificate(certificate) : null,
    }
  })
  docs.sort((a, b) => String(b.completedAt || '').localeCompare(String(a.completedAt || '')))
  return { docs }
}

// ---------------------------------------------------------------- student

async function ownEnrollments(payload: Payload, user: Actor) {
  const email = (user.email || '').trim().toLowerCase()
  const or: Doc[] = [{ student: { equals: user.id } }]
  if (email) or.push({ studentEmail: { equals: email } })
  const res = await api(payload).find({ collection: 'course-enrollments', where: { and: [{ paymentStatus: { equals: 'paid' } }, { or }] }, limit: 200, depth: 1, overrideAccess: true })
  return res.docs as Doc[]
}

export async function listStudentCertificates(payload: Payload, user: Actor) {
  const enrollments = await ownEnrollments(payload, user)
  const ids = enrollments.map((e) => e.id)
  const or: Doc[] = [{ student: { equals: user.id } }]
  if (ids.length) or.push({ enrollment: { in: ids } })
  const res = await api(payload).find({ collection: 'course-certificates', where: { or }, sort: '-issueDate', limit: 200, depth: 0, overrideAccess: true })
  const certificates = (res.docs as Doc[]).map(serializeCertificate)

  const covered = new Set(certificates.map((c) => c.enrollmentId))
  const pending = enrollments
    .filter((e) => !covered.has(Number(e.id)) && !e.certificateRejectedAt && checkEligibility(e, e.course as Doc).eligible)
    .map((e) => ({ enrollmentId: e.id, courseName: (e.course as Doc)?.title || 'Course', completedAt: e.completedAt }))

  return { certificates, pending }
}

export async function getStudentCertificateDownload(payload: Payload, user: Actor, id: number) {
  const doc = await findCertificate(payload, id)
  const owns =
    relId(doc.student) === user.id ||
    (await ownEnrollments(payload, user)).some((e) => Number(e.id) === relId(doc.enrollment))
  // Same answer as a missing one, so record ids cannot be probed.
  if (!owns) throw new ServiceError('Certificate not found.', 404)
  if (doc.status === 'revoked') throw new ServiceError('This certificate has been revoked and cannot be downloaded.', 403)
  return certificatePdf(payload, doc)
}

// ---------------------------------------------------------------- public

/** Only what an employer needs: no email, phone, record ids or revocation reason. */
export async function verifyCertificate(payload: Payload, rawId: string) {
  const certificateId = String(rawId || '').trim().toUpperCase()
  const notFound = () => new ServiceError('No certificate was found with this ID.', 404)
  if (!CERTIFICATE_ID_PATTERN.test(certificateId)) throw notFound()
  const res = await api(payload).find({ collection: 'course-certificates', where: { certificateId: { equals: certificateId } }, limit: 1, depth: 0, overrideAccess: true })
  const doc = res.docs[0] as Doc | undefined
  if (!doc) throw notFound()
  return {
    authentic: true,
    status: doc.status === 'revoked' ? 'REVOKED' : 'VALID',
    certificateId: doc.certificateId,
    studentName: doc.studentName,
    courseName: doc.courseName,
    completionDate: doc.completionDate,
    issueDate: doc.issueDate,
    issuedBy: 'Wellfind Academic',
  }
}
