import crypto from 'crypto'
import type { Payload } from 'payload'
import { ServiceError } from '@/services/studentService'

type Doc = Record<string, any>

function normalizeDigits(raw: unknown): string {
  return String(raw || '').replace(/\D/g, '')
}

function maskPhone(raw: unknown): string {
  const digits = normalizeDigits(raw)
  if (digits.length < 4) return 'Verified Phone'
  return `******${digits.slice(-4)}`
}

function parseEnrollmentIdInput(raw: unknown): number | null {
  const s = String(raw || '').trim()
  if (!s) return null
  const match = s.match(/^(?:wf-?(?:enr-?)?)?(\d+)$/i)
  if (!match) return null
  const num = Number(match[1])
  return Number.isInteger(num) && num > 0 ? num : null
}

function matchesStudentIdentifier(enrollment: Doc, rawIdentifier: unknown): boolean {
  const input = String(rawIdentifier || '').trim()
  if (!input) return false

  const parsedId = parseEnrollmentIdInput(input)
  if (parsedId !== null && Number(enrollment.id) === parsedId) {
    return true
  }

  const inputDigits = normalizeDigits(input)
  const phoneDigits = normalizeDigits(enrollment.studentPhone)
  if (inputDigits.length >= 10 && phoneDigits.length >= 10) {
    return inputDigits.slice(-10) === phoneDigits.slice(-10)
  }

  return false
}

async function findCourseBySlug(payload: Payload, slug: string): Promise<Doc> {
  const res = await (payload as any).find({
    collection: 'skill-courses',
    where: { slug: { equals: slug } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const course = res?.docs?.[0]
  if (!course) {
    throw new ServiceError('Course not found.', 404)
  }
  return course
}

function serializeReview(doc: Doc) {
  return {
    id: doc.id,
    studentName: String(doc.studentName || 'Student'),
    rating: Number(doc.rating || 5),
    comment: String(doc.comment || ''),
    verifiedVia: String(doc.verifiedVia || 'course_page'),
    createdAt: doc.createdAt,
  }
}

export async function listPublicCourseReviews(payload: Payload, slug: string) {
  const course = await findCourseBySlug(payload, slug)
  const res = await (payload as any).find({
    collection: 'course-reviews',
    where: {
      and: [
        { course: { equals: course.id } },
        { status: { equals: 'published' } },
      ],
    },
    sort: '-createdAt',
    limit: 100,
    depth: 0,
    overrideAccess: true,
  })

  const reviews = (res?.docs || []).map(serializeReview)
  const totalReviews = reviews.length
  const averageRating =
    totalReviews > 0
      ? Number(
          (
            reviews.reduce((sum: number, r: { rating: number }) => sum + r.rating, 0) /
            totalReviews
          ).toFixed(1),
        )
      : 0

  return {
    courseId: course.id,
    averageRating,
    totalReviews,
    reviews,
  }
}

export async function lookupStudentForCourseReview(
  payload: Payload,
  slug: string,
  identifier: string,
) {
  const cleanId = String(identifier || '').trim()
  if (!cleanId) {
    throw new ServiceError('Enter your Enrollment/Roll ID or registered phone number.', 400)
  }

  const course = await findCourseBySlug(payload, slug)
  const enrollmentsRes = await (payload as any).find({
    collection: 'course-enrollments',
    where: {
      and: [
        { course: { equals: course.id } },
        { paymentStatus: { equals: 'paid' } },
      ],
    },
    limit: 500,
    depth: 0,
    overrideAccess: true,
  })

  const matches = (enrollmentsRes?.docs || []).filter(
    (e: Doc) => e.status !== 'cancelled' && matchesStudentIdentifier(e, cleanId),
  )

  if (matches.length === 0) {
    throw new ServiceError(
      'No paid enrollment found for this course with that Phone Number or Enrollment ID.',
      404,
    )
  }

  // Prefer completed enrollment if student has multiple
  const enr: Doc =
    matches.find((e: Doc) => Number(e.completionPercent || 0) >= 100 || Boolean(e.completedAt)) ||
    matches[0]

  const isCompleted = Number(enr.completionPercent || 0) >= 100 || Boolean(enr.completedAt)
  if (!isCompleted) {
    throw new ServiceError(
      `Only students who have completed this course (100%) can rate it. Your current progress is ${Number(enr.completionPercent || 0)}%.`,
      403,
    )
  }

  const existingRes = await (payload as any).find({
    collection: 'course-reviews',
    where: { enrollment: { equals: enr.id } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const existing = existingRes?.docs?.[0] || null

  return {
    enrollmentId: enr.id,
    studentName: String(enr.studentName || 'Student'),
    maskedPhone: maskPhone(enr.studentPhone),
    completionPercent: Number(enr.completionPercent || 100),
    alreadyReviewed: Boolean(existing),
    existingReview: existing ? serializeReview(existing) : null,
  }
}

export async function submitCourseReviewByCourse(
  payload: Payload,
  slug: string,
  input: { enrollmentId?: number | string; identifier?: string; rating?: number; comment?: string },
) {
  const rating = Number(input.rating)
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new ServiceError('Please choose a rating between 1 and 5 stars.', 400)
  }
  const comment = String(input.comment || '').trim()
  if (comment.length < 5 || comment.length > 1000) {
    throw new ServiceError('Please write a review between 5 and 1000 characters.', 400)
  }

  const course = await findCourseBySlug(payload, slug)
  const enrollmentId = Number(input.enrollmentId)
  if (!Number.isInteger(enrollmentId) || enrollmentId <= 0) {
    throw new ServiceError('Student verification is required before submitting a review.', 400)
  }

  const enr = await (payload as any).findByID({
    collection: 'course-enrollments',
    id: enrollmentId,
    depth: 0,
    overrideAccess: true,
  })
  const enrCourseId = typeof enr?.course === 'object' ? enr.course?.id : enr?.course
  if (!enr || Number(enrCourseId) !== Number(course.id)) {
    throw new ServiceError('Enrollment not found for this course.', 404)
  }
  if (enr.paymentStatus !== 'paid' || enr.status === 'cancelled') {
    throw new ServiceError('Only paid enrollments can submit a course review.', 403)
  }
  if (!matchesStudentIdentifier(enr, input.identifier)) {
    throw new ServiceError('Verification failed. Phone number or Enrollment ID does not match.', 403)
  }
  if (Number(enr.completionPercent || 0) < 100 && !enr.completedAt) {
    throw new ServiceError('Only students who have completed 100% of this course can submit a review.', 403)
  }

  const existingRes = await (payload as any).find({
    collection: 'course-reviews',
    where: { enrollment: { equals: enr.id } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const existing = existingRes?.docs?.[0]

  const saved = existing
    ? await (payload as any).update({
        collection: 'course-reviews',
        id: existing.id,
        data: { rating, comment, studentName: enr.studentName, status: 'published' },
        overrideAccess: true,
      })
    : await (payload as any).create({
        collection: 'course-reviews',
        data: {
          course: course.id,
          enrollment: enr.id,
          studentName: enr.studentName,
          rating,
          comment,
          verifiedVia: 'course_page',
          status: 'published',
        },
        overrideAccess: true,
      })

  const summary = await listPublicCourseReviews(payload, slug)
  return {
    review: serializeReview(saved),
    ...summary,
  }
}

export async function generateEnrollmentReviewLink(payload: Payload, enrollmentId: number) {
  const enr = await (payload as any).findByID({
    collection: 'course-enrollments',
    id: enrollmentId,
    depth: 1,
    overrideAccess: true,
  })
  if (!enr) throw new ServiceError('Enrollment not found.', 404)
  if (enr.paymentStatus !== 'paid' || enr.status === 'cancelled') {
    throw new ServiceError('Only paid active enrollments can receive a review link.', 400)
  }

  let token = String(enr.reviewToken || '').trim()
  if (!token) {
    token = crypto.randomBytes(16).toString('hex')
    await (payload as any).update({
      collection: 'course-enrollments',
      id: enr.id,
      data: { reviewToken: token },
      overrideAccess: true,
    })
  }

  const publicBase = (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.wellfindacademic.com').replace(/\/+$/, '')
  const reviewUrl = `${publicBase}/courses/review/${token}`
  const courseTitle = typeof enr.course === 'object' ? String(enr.course?.title || 'Skill Course') : 'Skill Course'
  const phoneDigits = normalizeDigits(enr.studentPhone)
  const waPhone = phoneDigits.length === 10 ? `91${phoneDigits}` : phoneDigits
  const message = `Hi ${enr.studentName || 'Student'}, thank you for learning "${courseTitle}" with Wellfind Academic! Please share your verified rating & review here: ${reviewUrl}`
  const whatsappUrl = waPhone ? `https://wa.me/${waPhone}?text=${encodeURIComponent(message)}` : null

  return {
    enrollmentId: enr.id,
    reviewToken: token,
    reviewUrl,
    whatsappUrl,
    studentName: enr.studentName,
    courseTitle,
  }
}

export async function getReviewPageByToken(payload: Payload, token: string) {
  const cleanToken = String(token || '').trim()
  if (!cleanToken) throw new ServiceError('Invalid review link.', 400)

  const res = await (payload as any).find({
    collection: 'course-enrollments',
    where: { reviewToken: { equals: cleanToken } },
    limit: 1,
    depth: 1,
    overrideAccess: true,
  })
  const enr = res?.docs?.[0]
  if (!enr || enr.paymentStatus !== 'paid' || enr.status === 'cancelled') {
    throw new ServiceError('This review link is invalid or no longer active.', 404)
  }

  const course = typeof enr.course === 'object' ? enr.course : null
  const existingRes = await (payload as any).find({
    collection: 'course-reviews',
    where: { enrollment: { equals: enr.id } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const existing = existingRes?.docs?.[0] || null

  return {
    enrollmentId: enr.id,
    studentName: String(enr.studentName || 'Student'),
    maskedPhone: maskPhone(enr.studentPhone),
    completionPercent: Number(enr.completionPercent || 0),
    courseTitle: String(course?.title || 'Skill Course'),
    courseSlug: String(course?.slug || ''),
    thumbnail: String(course?.thumbnail || ''),
    instructorName: String(course?.instructorName || ''),
    alreadyReviewed: Boolean(existing),
    existingReview: existing ? serializeReview(existing) : null,
  }
}

export async function submitReviewByToken(
  payload: Payload,
  token: string,
  input: { identifier?: string; rating?: number; comment?: string },
) {
  const cleanToken = String(token || '').trim()
  if (!cleanToken) throw new ServiceError('Invalid review link.', 400)

  const rating = Number(input.rating)
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new ServiceError('Please select a rating between 1 and 5 stars.', 400)
  }
  const comment = String(input.comment || '').trim()
  if (comment.length < 5 || comment.length > 1000) {
    throw new ServiceError('Please write a review between 5 and 1000 characters.', 400)
  }

  const res = await (payload as any).find({
    collection: 'course-enrollments',
    where: { reviewToken: { equals: cleanToken } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const enr = res?.docs?.[0]
  if (!enr || enr.paymentStatus !== 'paid' || enr.status === 'cancelled') {
    throw new ServiceError('This review link is invalid or expired.', 404)
  }

  if (!matchesStudentIdentifier(enr, input.identifier)) {
    throw new ServiceError(
      'Verification failed. Enter your registered Phone Number or Enrollment ID to submit.',
      403,
    )
  }

  const courseId = typeof enr.course === 'object' ? enr.course?.id : enr.course
  const existingRes = await (payload as any).find({
    collection: 'course-reviews',
    where: { enrollment: { equals: enr.id } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const existing = existingRes?.docs?.[0]

  const saved = existing
    ? await (payload as any).update({
        collection: 'course-reviews',
        id: existing.id,
        data: { rating, comment, studentName: enr.studentName, status: 'published' },
        overrideAccess: true,
      })
    : await (payload as any).create({
        collection: 'course-reviews',
        data: {
          course: courseId,
          enrollment: enr.id,
          studentName: enr.studentName,
          rating,
          comment,
          verifiedVia: 'review_link',
          status: 'published',
        },
        overrideAccess: true,
      })

  return { review: serializeReview(saved) }
}
