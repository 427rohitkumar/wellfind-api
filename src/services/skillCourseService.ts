import { randomBytes } from 'node:crypto'
import type { Payload } from 'payload'
import { createOrder, getRazorpayConfig, verifyCheckoutSignature } from '@/lib/razorpay'
import { notifyCourseEnrollmentConfirmed, notifyStudentPortalCredentials } from '@/services/mailNotifications'
import { ServiceError } from '@/services/studentService'
import { byChapter, findDocs, norm, type Doc } from '@/services/studyMaterialService'

const api = (payload: Payload) => payload as any

const slugify = (text: string) =>
  text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || `course-${Date.now()}`

export interface SkillCourseInput {
  title: string
  subtitle?: string
  mainCategory?: 'IT' | 'Non-IT'
  category: string
  domain?: string
  skillLevel?: string
  instructorName?: string
  instructorBio?: string
  thumbnail?: string
  introVideoUrl?: string
  introVideoSource?: string
  introVideoDuration?: string
  toolsCovered?: string[]
  hardwareReq?: string
  certificateIncluded?: boolean
  certificateMinQuizScore?: number
  highlights?: string[]
  studyCourseName?: string
  planName?: string
  durationLabel?: string
  validityDays?: number
  regularPrice?: number
  salePrice: number
  razorpayEnabled?: boolean
  status?: 'published' | 'draft'
}

function computeExpiryMeta(enrollment: Doc) {
  const now = Date.now()
  const expMs = enrollment.expiresAt ? new Date(enrollment.expiresAt).getTime() : null
  const isExpiredByDate = expMs !== null && !Number.isNaN(expMs) && expMs < now
  const effectiveStatus =
    enrollment.status === 'cancelled'
      ? 'cancelled'
      : enrollment.status === 'expired' || isExpiredByDate
        ? 'expired'
        : 'active'

  const daysRemaining =
    expMs === null || Number.isNaN(expMs)
      ? null
      : Math.max(0, Math.ceil((expMs - now) / (1000 * 60 * 60 * 24)))

  return {
    effectiveStatus,
    isExpired: effectiveStatus !== 'active',
    daysRemaining,
  }
}

function serializeCourse(doc: Doc, enrollments: Doc[] = [], lessonCount = 0) {
  const paid = enrollments.filter((e) => e.paymentStatus === 'paid' && !e.isTestRecord)
  let activeStudents = 0
  let expiredStudents = 0
  let totalRevenue = 0

  for (const e of paid) {
    totalRevenue += Number(e.amountPaid || 0)
    const { effectiveStatus } = computeExpiryMeta(e)
    if (effectiveStatus === 'active') activeStudents += 1
    else if (effectiveStatus === 'expired') expiredStudents += 1
  }

  const regularPrice = Number(doc.regularPrice || 0)
  const salePrice = Number(doc.salePrice || 0)
  const discountPercent =
    regularPrice > salePrice && regularPrice > 0
      ? Math.round(((regularPrice - salePrice) / regularPrice) * 100)
      : 0

  return {
    id: doc.id,
    title: doc.title,
    subtitle: doc.subtitle || '',
    slug: doc.slug,
    mainCategory: doc.mainCategory || (/video|design|marketing|vocational/i.test(String(doc.category || '')) ? 'Non-IT' : 'IT'),
    category: doc.category,
    domain: doc.domain || '',
    skillLevel: doc.skillLevel || 'Beginner',
    instructorName: doc.instructorName || 'Wellfind Industry Faculty',
    instructorBio: doc.instructorBio || '',
    thumbnail: doc.thumbnail || '',
    introVideoUrl: doc.introVideoUrl || '',
    introVideoSource: doc.introVideoSource || '',
    introVideoDuration: doc.introVideoDuration || '',
    toolsCovered: Array.isArray(doc.toolsCovered) ? doc.toolsCovered : [],
    hardwareReq: doc.hardwareReq || '',
    certificateIncluded: Boolean(doc.certificateIncluded ?? true),
    certificateMinQuizScore: Number(doc.certificateMinQuizScore || 0),
    highlights: Array.isArray(doc.highlights) ? doc.highlights : [],
    studyCourseName: doc.studyCourseName || '',
    linkedLessonCount: lessonCount,
    planName: doc.planName || 'Standard Plan',
    durationLabel: doc.durationLabel || (Number(doc.validityDays) > 0 ? `${doc.validityDays} Days Access` : 'Lifetime Access'),
    validityDays: Number(doc.validityDays ?? 180),
    regularPrice,
    salePrice,
    discountPercent,
    razorpayEnabled: Boolean(doc.razorpayEnabled ?? true),
    status: doc.status || 'published',
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    analytics: {
      totalEnrolled: paid.length,
      activeStudents,
      expiredStudents,
      totalRevenue,
    },
  }
}

function serializeEnrollment(e: Doc) {
  const { effectiveStatus, isExpired, daysRemaining } = computeExpiryMeta(e)
  const courseObj = typeof e.course === 'object' && e.course !== null ? e.course : null
  return {
    id: e.id,
    courseId: courseObj ? courseObj.id : e.course,
    courseTitle: courseObj?.title || undefined,
    studentId: typeof e.student === 'object' && e.student !== null ? e.student.id : e.student || null,
    studentName: e.studentName,
    studentEmail: e.studentEmail,
    studentPhone: e.studentPhone || '',
    planName: e.planName || 'Standard Plan',
    durationLabel: e.durationLabel || 'Lifetime Access',
    amountPaid: Number(e.amountPaid || 0),
    currency: e.currency || 'INR',
    paymentStatus: e.paymentStatus || 'pending',
    paymentGateway: e.paymentGateway || 'razorpay',
    razorpayOrderId: e.razorpayOrderId || '',
    razorpayPaymentId: e.razorpayPaymentId || '',
    purchasedAt: e.purchasedAt || e.createdAt,
    expiresAt: e.expiresAt || null,
    status: effectiveStatus,
    isExpired,
    daysRemaining,
    completedLessonIds: Array.isArray(e.completedLessonIds) ? e.completedLessonIds.map(String) : [],
    questionSubmissions:
      e.questionSubmissions && typeof e.questionSubmissions === 'object' && !Array.isArray(e.questionSubmissions)
        ? e.questionSubmissions
        : {},
    completionPercent: Number(e.completionPercent || 0),
    completedLessonsCount: Number(e.completedLessonsCount || 0),
    totalLessonsCount: Number(e.totalLessonsCount || 0),
    completedQuestionsCount: Number(e.completedQuestionsCount || 0),
    totalQuestionsCount: Number(e.totalQuestionsCount || 0),
    quizCorrectCount: Number(e.quizCorrectCount || 0),
    quizAttemptedCount: Number(e.quizAttemptedCount || 0),
    lastLessonId: e.lastLessonId ? String(e.lastLessonId) : null,
    lastActivityAt: e.lastActivityAt || null,
    completedAt: e.completedAt || null,
    isTestRecord: Boolean(e.isTestRecord),
  }
}

async function getLessonCountsByCourse(payload: Payload): Promise<Map<string, number>> {
  const { docs } = await findDocs(payload, [{ track: { equals: 'course' } }], {
    limit: 10000,
    pagination: false,
    select: { courseName: true, status: true },
  })
  const counts = new Map<string, number>()
  for (const d of docs) {
    if (!d.courseName) continue
    const key = norm(String(d.courseName))
    counts.set(key, (counts.get(key) || 0) + 1)
  }
  return counts
}

/** List all skill courses with live enrollment counts (total, active, expired) and revenue. */
export async function listSkillCourses(payload: Payload) {
  const [coursesRes, enrollmentsRes, lessonCounts] = await Promise.all([
    api(payload).find({ collection: 'skill-courses', limit: 500, sort: '-createdAt', depth: 0, overrideAccess: true }),
    api(payload).find({ collection: 'course-enrollments', limit: 5000, pagination: false, depth: 0, overrideAccess: true }),
    getLessonCountsByCourse(payload),
  ])

  const byCourse = new Map<number | string, Doc[]>()
  for (const e of enrollmentsRes.docs as Doc[]) {
    const cid = typeof e.course === 'object' && e.course !== null ? e.course.id : e.course
    if (!byCourse.has(cid)) byCourse.set(cid, [])
    byCourse.get(cid)!.push(e)
  }

  const docs = (coursesRes.docs as Doc[]).map((c) => {
    const lCount = c.studyCourseName ? lessonCounts.get(norm(String(c.studyCourseName))) || 0 : 0
    return serializeCourse(c, byCourse.get(c.id) || [], lCount)
  })

  return { docs }
}

/** Single skill course detail + all paid/pending enrollments with purchase & expiry dates. */
export async function getSkillCourseDetail(payload: Payload, id: number | string) {
  const course = await api(payload).findByID({ collection: 'skill-courses', id, depth: 0, overrideAccess: true }).catch(() => null)
  if (!course) throw new ServiceError('Course not found.', 404)

  const [enrollmentsRes, lessonCounts] = await Promise.all([
    api(payload).find({
      collection: 'course-enrollments',
      where: { course: { equals: course.id } },
      limit: 2000,
      sort: '-purchasedAt',
      depth: 0,
      overrideAccess: true,
    }),
    getLessonCountsByCourse(payload),
  ])

  const allEnrollments = enrollmentsRes.docs as Doc[]
  const lCount = course.studyCourseName ? lessonCounts.get(norm(String(course.studyCourseName))) || 0 : 0

  return {
    course: serializeCourse(course, allEnrollments, lCount),
    enrollments: allEnrollments
      .filter((e) => e.paymentStatus === 'paid')
      .map(serializeEnrollment),
  }
}

/** Real-time Course Sales & Enrollment Analytics from DB (no mock data). */
export async function getCourseSalesAnalytics(payload: Payload) {
  const [coursesRes, enrollmentsRes, lessonCounts] = await Promise.all([
    api(payload).find({ collection: 'skill-courses', limit: 500, sort: '-createdAt', depth: 0, overrideAccess: true }),
    api(payload).find({ collection: 'course-enrollments', limit: 5000, sort: '-createdAt', depth: 1, overrideAccess: true }),
    getLessonCountsByCourse(payload),
  ])

  const allEnrollments = enrollmentsRes.docs as Doc[]
  const byCourse = new Map<number | string, Doc[]>()
  for (const e of allEnrollments) {
    const cid = typeof e.course === 'object' && e.course !== null ? e.course.id : e.course
    if (!byCourse.has(cid)) byCourse.set(cid, [])
    byCourse.get(cid)!.push(e)
  }

  const courseBreakdown = (coursesRes.docs as Doc[]).map((c) => {
    const lCount = c.studyCourseName ? lessonCounts.get(norm(String(c.studyCourseName))) || 0 : 0
    return serializeCourse(c, byCourse.get(c.id) || [], lCount)
  })

  const realEnrollments = allEnrollments.filter((e) => !e.isTestRecord)
  const testPaidEnrollments = allEnrollments.filter((e) => Boolean(e.isTestRecord) && e.paymentStatus === 'paid')
  const testRevenue = testPaidEnrollments.reduce((sum, e) => sum + Number(e.amountPaid || 0), 0)

  const paidEnrollments = realEnrollments.filter((e) => e.paymentStatus === 'paid')
  const pendingPayments = realEnrollments.filter((e) => e.paymentStatus === 'pending').length
  const totalRevenue = paidEnrollments.reduce((sum, e) => sum + Number(e.amountPaid || 0), 0)
  const activeStudents = courseBreakdown.reduce((sum, c) => sum + (c.analytics?.activeStudents || 0), 0)
  const expiredStudents = courseBreakdown.reduce((sum, c) => sum + (c.analytics?.expiredStudents || 0), 0)
  const averageCompletionRate =
    paidEnrollments.length > 0
      ? Math.round(
          paidEnrollments.reduce((sum, e) => sum + Number(e.completionPercent || 0), 0) /
            paidEnrollments.length,
        )
      : 0

  return {
    summary: {
      totalCourses: courseBreakdown.length,
      publishedCourses: courseBreakdown.filter((c) => c.status === 'published').length,
      totalEnrolled: paidEnrollments.length,
      activeStudents,
      expiredStudents,
      pendingPayments,
      totalRevenue,
      averageCompletionRate,
    },
    testSummary: {
      testStudentsCount: testPaidEnrollments.length,
      testRevenue,
    },
    courseBreakdown,
    recentEnrollments: allEnrollments.map(serializeEnrollment),
  }
}

/** Create or update a skill course (metadata, plan, duration, linked StudyCourse only — no content creation). */
export async function saveSkillCourse(payload: Payload, input: SkillCourseInput, id?: number | string) {
  if (!input.title?.trim()) throw new ServiceError('Course title is required.', 400)
  if (!input.category?.trim()) throw new ServiceError('Category is required.', 400)

  const validityDays = Math.max(0, Number(input.validityDays ?? 180))
  const salePrice = Math.max(0, Number(input.salePrice ?? 0))
  const regularPrice = Math.max(0, Number(input.regularPrice ?? 0))
  const baseSlug = slugify(input.title)

  const data: Record<string, unknown> = {
    title: input.title.trim(),
    subtitle: input.subtitle?.trim() || '',
    mainCategory:
      input.mainCategory === 'Non-IT' || input.mainCategory === 'IT'
        ? input.mainCategory
        : /video|design|marketing|vocational/i.test(input.category)
          ? 'Non-IT'
          : 'IT',
    category: input.category.trim(),
    domain: input.domain?.trim() || '',
    skillLevel: input.skillLevel?.trim() || 'Beginner',
    instructorName: input.instructorName?.trim() || 'Wellfind Industry Faculty',
    instructorBio: input.instructorBio?.trim() || '',
    thumbnail: input.thumbnail?.trim() || '',
    introVideoUrl: input.introVideoUrl?.trim() || '',
    introVideoSource: input.introVideoSource?.trim() || '',
    introVideoDuration: input.introVideoDuration?.trim() || '',
    toolsCovered: Array.isArray(input.toolsCovered) ? input.toolsCovered : [],
    hardwareReq: input.hardwareReq?.trim() || '',
    certificateIncluded: input.certificateIncluded ?? true,
    ...(input.certificateMinQuizScore !== undefined
      ? { certificateMinQuizScore: Math.min(100, Math.max(0, Number(input.certificateMinQuizScore) || 0)) }
      : {}),
    highlights: Array.isArray(input.highlights) ? input.highlights : [],
    studyCourseName: input.studyCourseName?.trim() || '',
    planName: input.planName?.trim() || 'Standard Plan',
    durationLabel: input.durationLabel?.trim() || (validityDays > 0 ? `${validityDays} Days Access` : 'Lifetime Access'),
    validityDays,
    regularPrice,
    salePrice,
    razorpayEnabled: input.razorpayEnabled ?? true,
    status: input.status === 'draft' ? 'draft' : 'published',
  }

  if (id) {
    const existing = await api(payload).findByID({ collection: 'skill-courses', id, depth: 0, overrideAccess: true }).catch(() => null)
    if (!existing) throw new ServiceError('Course not found.', 404)
    const updated = await api(payload).update({ collection: 'skill-courses', id, data, overrideAccess: true })
    return serializeCourse(updated)
  }

  // Ensure unique slug on create
  const existingSlug = await api(payload).find({
    collection: 'skill-courses',
    where: { slug: { equals: baseSlug } },
    limit: 1,
    overrideAccess: true,
  })
  data.slug = existingSlug.docs.length ? `${baseSlug}-${Date.now().toString().slice(-4)}` : baseSlug

  const created = await api(payload).create({ collection: 'skill-courses', data, overrideAccess: true })
  return serializeCourse(created)
}

export async function deleteSkillCourse(payload: Payload, id: number | string) {
  const paidRes = await api(payload).find({
    collection: 'course-enrollments',
    where: { and: [{ course: { equals: id } }, { paymentStatus: { equals: 'paid' } }] },
    limit: 1,
    overrideAccess: true,
  })
  if (paidRes.docs.length > 0) {
    throw new ServiceError('Cannot delete a course that already has paid student enrollments. Set it to Draft instead.', 400)
  }
  await api(payload).delete({ collection: 'skill-courses', id, overrideAccess: true })
  return { deleted: true }
}

/** List Content Manager StudyCourses so Course Manager can link content to a Skill Course. */
export async function listStudyCollectionsForCourse(payload: Payload) {
  const [rowsRes, lessonCounts] = await Promise.all([
    api(payload).find({ collection: 'study-courses', limit: 500, pagination: false, depth: 0, overrideAccess: true }),
    getLessonCountsByCourse(payload),
  ])

  const docs = (rowsRes.docs as Doc[]).map((r) => ({
    id: r.id,
    courseName: String(r.courseName),
    courseCategory: String(r.courseCategory || ''),
    description: String(r.description || ''),
    thumbnail: r.thumbnail || '',
    lessonCount: lessonCounts.get(norm(String(r.courseName))) || 0,
  }))
  docs.sort((a, b) => a.courseName.localeCompare(b.courseName))
  return { docs }
}

function parseOptionalDate(value?: string): Date | null {
  if (!value?.trim()) return null
  const parsed = new Date(value.trim())
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

function formatOfflinePaymentRef(paymentMethod?: string, paymentRef?: string): string {
  return [paymentMethod?.trim(), paymentRef?.trim()].filter(Boolean).join(' · ').slice(0, 100)
}

/** Admin manual/offline enrollment (e.g. cash/UPI offline with payment date, amount, and mode). */
export async function enrollStudentManually(
  payload: Payload,
  courseId: number | string,
  input: {
    studentEmail: string
    studentName: string
    studentPhone?: string
    studentCity?: string
    notes?: string
    amountPaid?: number
    validityDays?: number
    paidAt?: string
    paymentMethod?: string
    paymentRef?: string
    sendEmail?: boolean
  },
) {
  const course = await api(payload).findByID({ collection: 'skill-courses', id: courseId, depth: 0, overrideAccess: true }).catch(() => null)
  if (!course) throw new ServiceError('Course not found.', 404)

  const email = input.studentEmail?.trim().toLowerCase()
  const name = input.studentName?.trim()
  if (!email || !name) throw new ServiceError('Student name and email are required.', 400)

  const userRes = await api(payload).find({
    collection: 'users',
    where: { email: { equals: email } },
    limit: 1,
    overrideAccess: true,
  })
  const matchedUser = userRes.docs[0] || null

  const purchaseDate = parseOptionalDate(input.paidAt) || new Date()
  const days = Number(input.validityDays ?? course.validityDays ?? 180)
  const expiresAt = days > 0 ? new Date(purchaseDate.getTime() + days * 24 * 60 * 60 * 1000).toISOString() : null
  const offlineRef = formatOfflinePaymentRef(input.paymentMethod || 'Offline', input.paymentRef)
  const amountPaid = Math.max(0, Number(input.amountPaid ?? course.salePrice ?? 0))

  const enrollment = await api(payload).create({
    collection: 'course-enrollments',
    data: {
      course: course.id,
      student: matchedUser ? matchedUser.id : undefined,
      studentName: name,
      studentEmail: email,
      studentPhone: input.studentPhone?.trim() || '',
      studentCity: input.studentCity?.trim() || '',
      notes: input.notes?.trim() || '',
      planName: course.planName || 'Standard Plan',
      durationLabel: course.durationLabel || (days > 0 ? `${days} Days Access` : 'Lifetime Access'),
      amountPaid,
      currency: 'INR',
      paymentStatus: 'paid',
      paymentGateway: 'manual',
      razorpayPaymentId: offlineRef,
      purchasedAt: purchaseDate.toISOString(),
      expiresAt,
      status: 'active',
    },
    overrideAccess: true,
  })

  if (input.sendEmail !== false) {
    void notifyCourseEnrollmentConfirmed(payload, enrollment.id)
  }
  return serializeEnrollment(enrollment)
}

/** Admin confirms an existing pending enrollment as paid (offline/cash/UPI/bank transfer). */
export async function confirmCourseEnrollmentPayment(
  payload: Payload,
  enrollmentId: number | string,
  input: {
    amountPaid?: number
    paidAt?: string
    paymentMethod?: string
    paymentRef?: string
    notes?: string
    sendEmail?: boolean
  },
) {
  const existing = (await api(payload)
    .findByID({ collection: 'course-enrollments', id: enrollmentId, depth: 1, overrideAccess: true })
    .catch(() => null)) as Doc | null
  if (!existing) throw new ServiceError('Enrollment not found.', 404)
  if (existing.paymentStatus === 'paid') {
    throw new ServiceError('Enrollment payment is already confirmed.', 400)
  }

  const courseObj = typeof existing.course === 'object' && existing.course !== null ? (existing.course as Doc) : null
  const purchaseDate = parseOptionalDate(input.paidAt) || new Date()
  const days = Number(courseObj?.validityDays ?? 180)
  const expiresAt = days > 0 ? new Date(purchaseDate.getTime() + days * 24 * 60 * 60 * 1000).toISOString() : null
  const offlineRef = formatOfflinePaymentRef(input.paymentMethod || 'Offline', input.paymentRef)
  const amountPaid =
    input.amountPaid !== undefined && input.amountPaid !== null && String(input.amountPaid).trim() !== ''
      ? Math.max(0, Number(input.amountPaid))
      : Math.max(0, Number(existing.amountPaid ?? courseObj?.salePrice ?? 0))

  const updated = await api(payload).update({
    collection: 'course-enrollments',
    id: existing.id,
    data: {
      amountPaid,
      paymentStatus: 'paid',
      paymentGateway: 'manual',
      razorpayPaymentId: offlineRef || existing.razorpayPaymentId || 'Offline Confirmed',
      purchasedAt: purchaseDate.toISOString(),
      expiresAt,
      status: 'active',
      notes: input.notes?.trim() || existing.notes || '',
    },
    overrideAccess: true,
  })

  if (input.sendEmail !== false) {
    void notifyCourseEnrollmentConfirmed(payload, updated.id)
  }
  return serializeEnrollment(updated)
}

/** Generate/reset Wellfind Student Portal login credentials for a paid enrollment and email them. */
export async function generateStudentCredentialsForEnrollment(
  payload: Payload,
  enrollmentId: number | string,
) {
  const existing = (await api(payload)
    .findByID({ collection: 'course-enrollments', id: enrollmentId, depth: 1, overrideAccess: true })
    .catch(() => null)) as Doc | null
  if (!existing) throw new ServiceError('Enrollment not found.', 404)
  if (existing.paymentStatus !== 'paid') {
    throw new ServiceError('Please confirm payment before generating student portal credentials.', 400)
  }

  const email = String(existing.studentEmail || '').trim().toLowerCase()
  const name = String(existing.studentName || '').trim() || email.split('@')[0] || 'Student'
  if (!email) throw new ServiceError('Student email is required to generate credentials.', 400)

  const courseObj = typeof existing.course === 'object' && existing.course !== null ? (existing.course as Doc) : null
  const courseTitle = String(courseObj?.title || 'Skill Course')
  const tempPassword = `Wf@${randomBytes(4).toString('hex')}`

  const userRes = await api(payload).find({
    collection: 'users',
    where: { email: { equals: email } },
    limit: 1,
    overrideAccess: true,
  })
  let userDoc = (userRes.docs[0] as Doc | undefined) || null
  const isNewUser = !userDoc

  if (!userDoc) {
    // Avoid phone conflict if another user already holds the same phone number
    let safePhone: string | undefined = String(existing.studentPhone || '').trim() || undefined
    if (safePhone) {
      const digits = safePhone.replace(/\D/g, '')
      const tail10 = digits.length >= 10 ? digits.slice(-10) : digits
      if (tail10) {
        const phoneDup = await api(payload).find({
          collection: 'users',
          where: { phone: { like: tail10 } },
          limit: 1,
          overrideAccess: true,
        })
        if (phoneDup.docs.length > 0) safePhone = undefined
      }
    }

    userDoc = (await api(payload).create({
      collection: 'users',
      data: {
        email,
        fullName: name,
        ...(safePhone ? { phone: safePhone } : {}),
        password: tempPassword,
        role: 'student',
        roles: ['student'],
        status: 'active',
      },
      context: { skipAccountMail: true },
      overrideAccess: true,
    })) as Doc
  } else {
    const mergedRoles = Array.from(
      new Set([
        ...(Array.isArray(userDoc.roles) ? userDoc.roles : []),
        userDoc.role,
        'student',
      ].filter(Boolean)),
    )
    userDoc = (await api(payload).update({
      collection: 'users',
      id: userDoc.id,
      data: {
        password: tempPassword,
        roles: mergedRoles,
        role: userDoc.role || 'student',
        status: 'active',
      },
      context: { skipAccountMail: true },
      overrideAccess: true,
    })) as Doc
  }

  // Link this enrollment (and any other unlinked enrollments for the same email) to this user
  const updated = (await api(payload).update({
    collection: 'course-enrollments',
    id: existing.id,
    data: { student: userDoc.id },
    overrideAccess: true,
  })) as Doc

  const unlinked = await api(payload).find({
    collection: 'course-enrollments',
    where: {
      and: [
        { studentEmail: { equals: email } },
        { id: { not_equals: existing.id } },
      ],
    },
    limit: 50,
    depth: 0,
    overrideAccess: true,
  })
  for (const row of unlinked.docs as Doc[]) {
    if (!row.student) {
      await api(payload).update({
        collection: 'course-enrollments',
        id: row.id,
        data: { student: userDoc.id },
        overrideAccess: true,
      })
    }
  }

  const portalUrl = (process.env.STUDENT_PORTAL_URL || 'https://students.wellfindacademic.com').replace(/\/$/, '')
  const loginUrl = `${portalUrl}/login`

  const emailSent = await notifyStudentPortalCredentials(payload, {
    enrollmentId: existing.id,
    studentName: name,
    email,
    tempPassword,
    courseTitle,
    portalUrl,
    loginUrl,
  })

  return {
    enrollment: serializeEnrollment({ ...updated, course: courseObj || updated.course }),
    credentials: {
      email,
      tempPassword,
      portalUrl,
      loginUrl,
      isNewUser,
      emailSent,
    },
  }
}

/** List published courses for Enrollment / Payment Link dropdowns (teachers + staff). */
export async function listPublishedCourseCatalog(payload: Payload) {
  const res = await api(payload).find({
    collection: 'skill-courses',
    where: { status: { equals: 'published' } },
    limit: 500,
    sort: 'title',
    depth: 0,
    overrideAccess: true,
  })
  return { docs: (res.docs as Doc[]).map((c) => serializeCourse(c)) }
}

/** Generate a shareable Razorpay course payment link for a student. */
export async function createCoursePaymentLink(
  payload: Payload,
  courseId: number | string,
  input: {
    studentEmail: string
    studentName: string
    studentPhone: string
    studentCity?: string
    notes?: string
    amountPaid?: number
    discountPercent?: number
  },
) {
  const course = await api(payload).findByID({ collection: 'skill-courses', id: courseId, depth: 0, overrideAccess: true }).catch(() => null)
  if (!course || course.status !== 'published') throw new ServiceError('Selected course is not available.', 404)

  const email = input.studentEmail?.trim().toLowerCase()
  const name = input.studentName?.trim()
  const phone = input.studentPhone?.trim()
  if (!name || !email || !phone) {
    throw new ServiceError('Student name, email, and phone number are required.', 400)
  }

  const userRes = await api(payload).find({
    collection: 'users',
    where: { email: { equals: email } },
    limit: 1,
    overrideAccess: true,
  })
  const matchedUser = userRes.docs[0] || null

  const days = Number(course.validityDays ?? 180)
  const durationLabel = course.durationLabel || (days > 0 ? `${days} Days Access` : 'Lifetime Access')
  const basePrice = Math.max(0, Number(course.salePrice ?? 0))
  let amountPaid = basePrice
  if (input.amountPaid !== undefined && input.amountPaid !== null && Number.isFinite(Number(input.amountPaid))) {
    amountPaid = Math.max(0, Math.round(Number(input.amountPaid)))
  } else if (
    input.discountPercent !== undefined &&
    input.discountPercent !== null &&
    Number.isFinite(Number(input.discountPercent))
  ) {
    const pct = Math.min(100, Math.max(0, Number(input.discountPercent)))
    amountPaid = Math.max(0, Math.round(basePrice * (1 - pct / 100)))
  }
  const token = randomBytes(16).toString('hex')
  const now = new Date()

  const enrollment = await api(payload).create({
    collection: 'course-enrollments',
    data: {
      course: course.id,
      student: matchedUser ? matchedUser.id : undefined,
      studentName: name,
      studentEmail: email,
      studentPhone: phone,
      studentCity: input.studentCity?.trim() || '',
      notes: input.notes?.trim() || '',
      planName: course.planName || 'Standard Plan',
      durationLabel,
      amountPaid,
      currency: 'INR',
      paymentStatus: amountPaid === 0 ? 'paid' : 'pending',
      paymentGateway: amountPaid === 0 ? 'manual' : 'razorpay',
      paymentToken: token,
      ...(amountPaid === 0
        ? {
            purchasedAt: now.toISOString(),
            expiresAt: days > 0 ? new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString() : null,
          }
        : {}),
      status: 'active',
    },
    overrideAccess: true,
  })

  return {
    enrollment: serializeEnrollment(enrollment),
    paymentToken: token,
    paymentPath: `/pay/course/${token}`,
  }
}

/** Public payment page: fetch course enrollment details by token. */
export async function getPublicCoursePayment(payload: Payload, token: string) {
  const cleanToken = String(token || '').trim()
  if (!cleanToken) throw new ServiceError('Invalid payment link.', 400)

  const res = await api(payload).find({
    collection: 'course-enrollments',
    where: { paymentToken: { equals: cleanToken } },
    limit: 1,
    depth: 1,
    overrideAccess: true,
  })
  const e = res.docs[0] as Doc | undefined
  if (!e) throw new ServiceError('Payment link not found or expired.', 404)

  const courseObj = typeof e.course === 'object' && e.course !== null ? serializeCourse(e.course) : null
  return {
    token: cleanToken,
    enrollmentId: e.id,
    studentName: e.studentName,
    studentEmail: e.studentEmail,
    studentPhone: e.studentPhone || '',
    studentCity: e.studentCity || '',
    courseTitle: courseObj?.title || 'Skill Course',
    mainCategory: courseObj?.mainCategory || 'IT',
    courseCategory: courseObj?.category || 'Skill Course',
    planName: e.planName || courseObj?.planName || 'Standard Plan',
    durationLabel: e.durationLabel || courseObj?.durationLabel || 'Access',
    amountInr: Number(e.amountPaid || 0),
    paymentStatus: e.paymentStatus || 'pending',
    razorpayPaymentId: e.razorpayPaymentId || '',
    purchasedAt: e.purchasedAt || null,
    expiresAt: e.expiresAt || null,
  }
}

/** Public payment page: create Razorpay order for a token. */
export async function createPublicCoursePaymentOrder(payload: Payload, token: string) {
  const cleanToken = String(token || '').trim()
  const res = await api(payload).find({
    collection: 'course-enrollments',
    where: { paymentToken: { equals: cleanToken } },
    limit: 1,
    depth: 1,
    overrideAccess: true,
  })
  const e = res.docs[0] as Doc | undefined
  if (!e) throw new ServiceError('Payment link not found.', 404)
  if (e.paymentStatus === 'paid') throw new ServiceError('This course payment is already completed.', 400)

  const courseObj = typeof e.course === 'object' && e.course !== null ? e.course : null
  const amountInr = Math.max(0, Number(e.amountPaid || 0))
  const cfg = getRazorpayConfig()
  if (!cfg.configured || !cfg.keyId) {
    throw new ServiceError('Razorpay payment gateway is not configured on the server.', 503)
  }

  const amountPaise = Math.round(amountInr * 100)
  const order = await createOrder({
    amountPaise,
    receipt: `cpay_${e.id}_${Date.now()}`.slice(0, 40),
    notes: {
      enrollmentId: String(e.id),
      courseTitle: String(courseObj?.title || 'Skill Course').slice(0, 80),
      studentEmail: String(e.studentEmail || '').slice(0, 80),
    },
  })

  await api(payload).update({
    collection: 'course-enrollments',
    id: e.id,
    data: { razorpayOrderId: order.id },
    overrideAccess: true,
  })

  return {
    keyId: cfg.keyId,
    orderId: order.id,
    amount: amountPaise,
    currency: 'INR',
  }
}

/** Public payment page: verify Razorpay payment and unlock course. */
export async function verifyPublicCoursePayment(
  payload: Payload,
  token: string,
  body: { razorpay_order_id?: string; razorpay_payment_id?: string; razorpay_signature?: string },
) {
  const orderId = body.razorpay_order_id?.trim()
  const paymentId = body.razorpay_payment_id?.trim()
  const signature = body.razorpay_signature?.trim()
  if (!orderId || !paymentId || !signature) {
    throw new ServiceError('Missing Razorpay payment confirmation fields.', 400)
  }

  if (!verifyCheckoutSignature(orderId, paymentId, signature)) {
    throw new ServiceError('Invalid Razorpay payment signature.', 400)
  }

  const res = await api(payload).find({
    collection: 'course-enrollments',
    where: { paymentToken: { equals: String(token || '').trim() } },
    limit: 1,
    depth: 1,
    overrideAccess: true,
  })
  const e = res.docs[0] as Doc | undefined
  if (!e) throw new ServiceError('Payment link not found.', 404)

  const courseObj = typeof e.course === 'object' && e.course !== null ? e.course : null
  const now = new Date()
  const days = Number(courseObj?.validityDays ?? 180)
  const expiresAt = days > 0 ? new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString() : null

  const updated = await api(payload).update({
    collection: 'course-enrollments',
    id: e.id,
    data: {
      paymentStatus: 'paid',
      razorpayPaymentId: paymentId,
      razorpaySignature: signature,
      purchasedAt: now.toISOString(),
      expiresAt,
      status: 'active',
    },
    overrideAccess: true,
  })

  void notifyCourseEnrollmentConfirmed(payload, updated.id)
  return { settled: true, enrollment: serializeEnrollment(updated) }
}

/** Student Portal: list purchased courses (with Content Manager lessons if active) + available published catalog. */
export async function listStudentCourses(payload: Payload, user: { id: number; email?: string; name?: string }) {
  const email = (user.email || '').trim().toLowerCase()
  const orFilter: any[] = [{ student: { equals: user.id } }]
  if (email) orFilter.push({ studentEmail: { equals: email } })

  const [enrollmentsRes, publishedRes, studyCoursesRes] = await Promise.all([
    api(payload).find({
      collection: 'course-enrollments',
      where: { and: [{ paymentStatus: { equals: 'paid' } }, { or: orFilter }] },
      limit: 200,
      sort: '-purchasedAt',
      depth: 1,
      overrideAccess: true,
    }),
    api(payload).find({
      collection: 'skill-courses',
      where: { status: { equals: 'published' } },
      limit: 200,
      sort: '-createdAt',
      depth: 0,
      overrideAccess: true,
    }),
    api(payload).find({
      collection: 'study-courses',
      limit: 500,
      pagination: false,
      depth: 0,
      overrideAccess: true,
    }),
  ])

  const enrolledDocs = enrollmentsRes.docs as Doc[]
  const studyCourseDocs = studyCoursesRes.docs as Doc[]

  // Map each SkillCourse ID -> Set of normalized StudyCourse names (from both SkillCourse.studyCourseName and StudyCourses.linkedSkillCourseIds)
  const studyNamesBySkillCourseId = new Map<string, Set<string>>()
  const addStudyName = (skillCourseId: unknown, rawName: unknown) => {
    const idKey = skillCourseId !== undefined && skillCourseId !== null ? String(skillCourseId) : ''
    const nameKey = rawName ? norm(String(rawName)) : ''
    if (!idKey || !nameKey) return
    if (!studyNamesBySkillCourseId.has(idKey)) studyNamesBySkillCourseId.set(idKey, new Set())
    studyNamesBySkillCourseId.get(idKey)!.add(nameKey)
  }

  for (const sc of studyCourseDocs) {
    if (Array.isArray(sc.linkedSkillCourseIds)) {
      for (const sid of sc.linkedSkillCourseIds) {
        addStudyName(sid, sc.courseName)
      }
    }
  }
  for (const e of enrolledDocs) {
    const c = typeof e.course === 'object' && e.course !== null ? e.course : null
    if (c?.id && c?.studyCourseName) addStudyName(c.id, c.studyCourseName)
  }
  for (const c of publishedRes.docs as Doc[]) {
    if (c?.id && c?.studyCourseName) addStudyName(c.id, c.studyCourseName)
  }

  const linkedNames = new Set<string>()
  for (const e of enrolledDocs) {
    const c = typeof e.course === 'object' && e.course !== null ? e.course : null
    const cId = c ? String(c.id) : String(e.course || '')
    const names = studyNamesBySkillCourseId.get(cId)
    if (names) {
      for (const n of names) linkedNames.add(n)
    }
  }

  // Fetch published Content Manager lessons for all linked StudyCourses
  const lessonsByCourse = new Map<string, any[]>()
  if (linkedNames.size > 0) {
    const { docs: materialDocs } = await findDocs(
      payload,
      [{ track: { equals: 'course' } }, { status: { equals: 'published' } }],
      { limit: 2000, pagination: false, select: undefined },
    )
    for (const m of materialDocs) {
      if (!m.courseName) continue
      const k = norm(String(m.courseName))
      if (!linkedNames.has(k)) continue
      if (!lessonsByCourse.has(k)) lessonsByCourse.set(k, [])
      lessonsByCourse.get(k)!.push(m)
    }
    for (const [k, list] of lessonsByCourse.entries()) {
      list.sort(byChapter)
      lessonsByCourse.set(
        k,
        list.map((d) => ({
          id: d.id,
          title: d.title,
          slug: d.urlSlug || String(d.id),
          contentType: d.contentType || 'Chapter Notes',
          chapterNumber: d.chapterNumber ?? null,
          chapterTitle: d.chapterTitle || '',
          summary: d.summary || d.intro || '',
          intro: d.intro || '',
          learnPoints: Array.isArray(d.learnPoints) ? d.learnPoints : [],
          keyPoints: Array.isArray(d.keyPoints) ? d.keyPoints : [],
          sections: Array.isArray(d.sections) ? d.sections : [],
          body: d.body || null,
          youtubeUrl: Array.isArray(d.videos) && d.videos[0]?.videoId ? `https://www.youtube.com/watch?v=${d.videos[0].videoId}` : '',
          playerUrl: Array.isArray(d.sections) && d.sections[0]?.playerUrl ? String(d.sections[0].playerUrl) : '',
          playerName: Array.isArray(d.sections) && d.sections[0]?.playerName ? String(d.sections[0].playerName) : '',
          readingMinutes: d.readingMinutes || null,
          practiceQuestions: d.questions || null,
          courseName: d.courseName || '',
          courseCategory: d.courseCategory || '',
          updatedAt: d.updatedAt,
        })),
      )
    }
  }

  const enrolled = enrolledDocs.map((e) => {
    const meta = serializeEnrollment(e)
    const c = typeof e.course === 'object' && e.course !== null ? serializeCourse(e.course) : null
    const cId = c ? String(c.id) : String(meta.courseId || '')
    const names = studyNamesBySkillCourseId.get(cId)
    const hw = String(c?.hardwareReq || '')
    const keepContentAfterExpiry =
      meta.status !== 'cancelled' &&
      (/Access:\s*Keep Content After Expiry/i.test(hw) ||
        (/Mode:\s*(?:Hybrid|Online \(Recorded \+ Live)/i.test(hw) && !/Access:\s*Lock After Expiry/i.test(hw)))
    const lessons: any[] = []
    const seenIds = new Set<string>()
    if ((!meta.isExpired || keepContentAfterExpiry) && names) {
      for (const n of names) {
        for (const lesson of lessonsByCourse.get(n) || []) {
          const lid = String(lesson.id)
          if (!seenIds.has(lid)) {
            seenIds.add(lid)
            lessons.push(lesson)
          }
        }
      }
    }

    const stats = computeEnrollmentProgressStats(lessons, meta.completedLessonIds, meta.questionSubmissions)

    return {
      ...meta,
      ...stats,
      keepContentAfterExpiry,
      classesEnded: meta.isExpired && keepContentAfterExpiry,
      course: c,
      lessons,
      totalLessons: lessons.length,
    }
  })

  const activeCourseIds = new Set(enrolled.filter((e) => !e.isExpired).map((e) => e.courseId))
  const lessonCounts = await getLessonCountsByCourse(payload)

  const catalog = (publishedRes.docs as Doc[]).map((c) => {
    const names = studyNamesBySkillCourseId.get(String(c.id))
    let lCount = 0
    if (names) {
      for (const n of names) lCount += lessonCounts.get(n) || 0
    }
    return {
      ...serializeCourse(c, [], lCount),
      isEnrolled: activeCourseIds.has(c.id),
    }
  })

  return { enrolled, catalog }
}

/** Course Manager: inspect the Content Manager collection & all lessons allocated to a Skill Course. */
export async function getSkillCourseMaterial(payload: Payload, courseId: number | string) {
  const course = await api(payload).findByID({ collection: 'skill-courses', id: courseId, depth: 0, overrideAccess: true }).catch(() => null)
  if (!course) throw new ServiceError('Course not found.', 404)

  const linkedName = course.studyCourseName ? String(course.studyCourseName).trim() : ''
  if (!linkedName) {
    return {
      courseId: course.id,
      courseTitle: course.title,
      studyCourseName: '',
      studyCourse: null,
      lessons: [],
    }
  }

  const [studyCourseRes, materialRes] = await Promise.all([
    api(payload).find({
      collection: 'study-courses',
      where: { courseName: { equals: linkedName } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    }),
    findDocs(payload, [{ track: { equals: 'course' } }], { limit: 2000, pagination: false, select: undefined }),
  ])

  const key = norm(linkedName)
  const lessons = (materialRes.docs as Doc[])
    .filter((d) => d.courseName && norm(String(d.courseName)) === key)
    .sort(byChapter)
    .map((d) => ({
      id: d.id,
      chapterNumber: d.chapterNumber ?? null,
      chapterTitle: d.chapterTitle || '',
      title: d.title,
      contentType: d.contentType || 'Chapter Notes',
      summary: d.summary || d.intro || '',
      body: d.body || '',
      readingMinutes: d.readingMinutes || null,
      status: d.status || 'draft',
      access: d.access || 'private',
      updatedAt: d.updatedAt,
    }))

  const sc = studyCourseRes.docs[0] || null
  return {
    courseId: course.id,
    courseTitle: course.title,
    studyCourseName: linkedName,
    studyCourse: sc
      ? {
          id: sc.id,
          courseName: sc.courseName,
          courseCategory: sc.courseCategory,
          description: sc.description || '',
          thumbnail: sc.thumbnail || '',
        }
      : null,
    lessons,
  }
}

/** Student Portal: create a Razorpay order to purchase a SkillCourse (or activate free course immediately). */
export async function createStudentCourseOrder(
  payload: Payload,
  user: { id: number; email?: string; name?: string; phone?: string },
  courseId: number | string,
) {
  const course = await api(payload).findByID({ collection: 'skill-courses', id: courseId, depth: 0, overrideAccess: true }).catch(() => null)
  if (!course || course.status !== 'published') {
    throw new ServiceError('Course is not available for purchase.', 404)
  }

  const amountInr = Math.max(0, Number(course.salePrice || 0))
  const email = (user.email || '').trim().toLowerCase()
  const studentName = user.name || email.split('@')[0] || 'Student'
  const days = Number(course.validityDays ?? 180)
  const durationLabel = course.durationLabel || (days > 0 ? `${days} Days Access` : 'Lifetime Access')

  // Free course: activate immediately
  if (amountInr === 0) {
    const now = new Date()
    const expiresAt = days > 0 ? new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString() : null
    const enrollment = await api(payload).create({
      collection: 'course-enrollments',
      data: {
        course: course.id,
        student: user.id,
        studentName,
        studentEmail: email || `student-${user.id}@wellfind.local`,
        studentPhone: user.phone || '',
        planName: course.planName || 'Free Plan',
        durationLabel,
        amountPaid: 0,
        currency: 'INR',
        paymentStatus: 'paid',
        paymentGateway: 'manual',
        purchasedAt: now.toISOString(),
        expiresAt,
        status: 'active',
      },
      overrideAccess: true,
    })
    return { freeEnrolled: true, enrollment: serializeEnrollment(enrollment) }
  }

  if (!course.razorpayEnabled) {
    throw new ServiceError('Online Razorpay checkout is disabled for this course.', 400)
  }

  const cfg = getRazorpayConfig()
  if (!cfg.configured || !cfg.keyId) {
    throw new ServiceError('Razorpay payment gateway is not configured on the server.', 503)
  }

  const amountPaise = Math.round(amountInr * 100)
  const order = await createOrder({
    amountPaise,
    receipt: `crs_${course.id}_${user.id}_${Date.now()}`.slice(0, 40),
    notes: {
      courseId: String(course.id),
      courseTitle: String(course.title).slice(0, 80),
      studentId: String(user.id),
    },
  })

  await api(payload).create({
    collection: 'course-enrollments',
    data: {
      course: course.id,
      student: user.id,
      studentName,
      studentEmail: email || `student-${user.id}@wellfind.local`,
      studentPhone: user.phone || '',
      planName: course.planName || 'Standard Plan',
      durationLabel,
      amountPaid: amountInr,
      currency: 'INR',
      paymentStatus: 'pending',
      paymentGateway: 'razorpay',
      razorpayOrderId: order.id,
      status: 'active',
    },
    overrideAccess: true,
  })

  return {
    freeEnrolled: false,
    keyId: cfg.keyId,
    orderId: order.id,
    amountPaise,
    currency: 'INR',
    name: 'Wellfind Academic',
    description: `${course.title} (${durationLabel})`,
    prefill: {
      name: studentName,
      email: email || '',
      contact: user.phone || '',
    },
  }
}

/** Student Portal: verify Razorpay payment signature and unlock the purchased course. */
export async function verifyStudentCoursePayment(
  payload: Payload,
  user: { id: number; email?: string },
  courseId: number | string,
  body: { razorpay_order_id?: string; razorpay_payment_id?: string; razorpay_signature?: string },
) {
  const orderId = body.razorpay_order_id?.trim()
  const paymentId = body.razorpay_payment_id?.trim()
  const signature = body.razorpay_signature?.trim()

  if (!orderId || !paymentId || !signature) {
    throw new ServiceError('Missing Razorpay payment confirmation fields.', 400)
  }

  const valid = verifyCheckoutSignature(orderId, paymentId, signature)
  if (!valid) {
    throw new ServiceError('Invalid Razorpay payment signature.', 400)
  }

  const existingRes = await api(payload).find({
    collection: 'course-enrollments',
    where: { razorpayOrderId: { equals: orderId } },
    limit: 1,
    overrideAccess: true,
  })
  const enrollment = existingRes.docs[0]
  if (!enrollment) {
    throw new ServiceError('Enrollment order not found.', 404)
  }

  const course = await api(payload).findByID({ collection: 'skill-courses', id: courseId, depth: 0, overrideAccess: true }).catch(() => null)
  const now = new Date()
  const days = Number(course?.validityDays ?? 180)
  const expiresAt = days > 0 ? new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString() : null

  const updated = await api(payload).update({
    collection: 'course-enrollments',
    id: enrollment.id,
    data: {
      student: enrollment.student || user.id,
      paymentStatus: 'paid',
      razorpayPaymentId: paymentId,
      razorpaySignature: signature,
      purchasedAt: now.toISOString(),
      expiresAt,
      status: 'active',
    },
    overrideAccess: true,
  })

  void notifyCourseEnrollmentConfirmed(payload, updated.id)
  return { settled: true, enrollment: serializeEnrollment(updated) }
}

/**
 * Public course detail + syllabus outline (no private lesson HTML/answers exposed)
 * for wellfindacademic.com/courses/[slug].
 */
export async function getPublicSkillCourseDetail(payload: Payload, slugOrId: string) {
  const clean = String(slugOrId || '').trim()
  if (!clean) throw new ServiceError('Course not found.', 404)

  const res = await api(payload).find({
    collection: 'skill-courses',
    where: {
      and: [
        { status: { equals: 'published' } },
        {
          or: [
            { slug: { equals: clean } },
            ...(/^\d+$/.test(clean) ? [{ id: { equals: Number(clean) } }] : []),
          ],
        },
      ],
    },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const courseDoc = res.docs[0] as Doc | undefined
  if (!courseDoc) throw new ServiceError('Course not found.', 404)

  const course = serializeCourse(courseDoc)
  const linkedName = course.studyCourseName ? String(course.studyCourseName).trim() : ''
  let studyCourse: { courseName: string; courseCategory: string; description: string; thumbnail: string } | null = null
  let syllabus: Array<{
    id: number | string
    chapterNumber: number | null
    chapterTitle: string
    title: string
    summary: string
    readingMinutes: number | null
    sectionCount: number
    sectionTitles: string[]
    questionCount: number
  }> = []

  if (linkedName) {
    const [studyCourseRes, materialRes] = await Promise.all([
      api(payload).find({
        collection: 'study-courses',
        where: { courseName: { equals: linkedName } },
        limit: 1,
        depth: 0,
        overrideAccess: true,
      }),
      findDocs(
        payload,
        [{ track: { equals: 'course' } }, { status: { equals: 'published' } }],
        { limit: 500, pagination: false, select: { body: false } },
      ),
    ])
    const sc = studyCourseRes.docs[0]
    if (sc) {
      studyCourse = {
        courseName: sc.courseName,
        courseCategory: sc.courseCategory,
        description: sc.description || '',
        thumbnail: sc.thumbnail || '',
      }
    }
    const key = norm(linkedName)
    syllabus = (materialRes.docs as Doc[])
      .filter((d) => d.courseName && norm(String(d.courseName)) === key)
      .sort(byChapter)
      .map((d) => {
        const secs = Array.isArray(d.sections) ? d.sections : []
        const qs = Array.isArray(d.questions) ? d.questions : []
        return {
          id: d.id,
          chapterNumber: d.chapterNumber ?? null,
          chapterTitle: d.chapterTitle || '',
          title: d.title,
          summary: d.summary || d.intro || '',
          readingMinutes: d.readingMinutes || null,
          sectionCount: secs.length,
          sectionTitles: secs.map((s: any) => String(s?.title || '').trim()).filter(Boolean),
          questionCount: qs.length,
        }
      })
  }

  return { course, studyCourse, syllabus }
}

type QuestionSubmissionRecord = {
  type: 'mcq' | 'short' | 'long'
  mcqMode?: 'static' | 'dynamic'
  status: 'completed'
  selectedOption?: string
  isCorrect?: boolean
  answerText?: string
  wordCount?: number
  minWords?: number
  submittedAt: string
}

type QuestionSubmissionsMap = Record<string, Record<string, QuestionSubmissionRecord>>

function stripHtmlTags(raw: unknown): string {
  return String(raw || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function countWords(raw: unknown): number {
  const cleaned = String(raw || '').trim()
  if (!cleaned) return 0
  return cleaned.split(/\s+/).filter(Boolean).length
}

function isMcqOptionCorrect(question: Doc, selectedOption: string): boolean {
  const chosen = stripHtmlTags(selectedOption).toLowerCase()
  if (!chosen) return false

  const options: string[] = Array.isArray(question?.options)
    ? question.options.map((o: unknown) => stripHtmlTags(o))
    : []
  const answerRaw = stripHtmlTags(question?.correctOption || question?.answer || '').toLowerCase()
  if (!answerRaw) return false

  if (chosen === answerRaw) return true

  const chosenIdx = options.findIndex((opt) => opt.toLowerCase() === chosen)
  if (chosenIdx >= 0) {
    const letters = ['a', 'b', 'c', 'd', 'e', 'f']
    const letter = letters[chosenIdx]
    const numStr = String(chosenIdx + 1)
    if (
      answerRaw === letter ||
      answerRaw === `option ${letter}` ||
      answerRaw === `${letter})` ||
      answerRaw === `${letter}.` ||
      answerRaw === numStr ||
      answerRaw === `option ${numStr}`
    ) {
      return true
    }
    if (answerRaw.startsWith(`${letter})`) || answerRaw.startsWith(`${letter}.`)) {
      return true
    }
  }

  return false
}

function computeEnrollmentProgressStats(
  lessons: any[],
  completedLessonIdsInput: string[] = [],
  submissionsInput: QuestionSubmissionsMap = {},
) {
  const completedSet = new Set(completedLessonIdsInput.map(String))
  const submissions: QuestionSubmissionsMap =
    submissionsInput && typeof submissionsInput === 'object' && !Array.isArray(submissionsInput)
      ? { ...submissionsInput }
      : {}

  let totalFraction = 0
  let totalQuestionsCount = 0
  let completedQuestionsCount = 0
  let quizAttemptedCount = 0
  let quizCorrectCount = 0

  for (const lesson of lessons) {
    const lKey = String(lesson.id)
    const qs: any[] = Array.isArray(lesson.practiceQuestions)
      ? lesson.practiceQuestions
      : Array.isArray(lesson.questions)
        ? lesson.questions
        : []
    const lessonSubs = submissions[lKey] || {}

    if (qs.length > 0) {
      totalQuestionsCount += qs.length
      let doneInLesson = 0

      qs.forEach((pq, idx) => {
        const qKey = pq?.id ? String(pq.id) : `q_${idx}`
        const sub = lessonSubs[qKey]
        if (sub?.status === 'completed') {
          doneInLesson += 1
          completedQuestionsCount += 1
          if (sub.type === 'mcq' && typeof sub.isCorrect === 'boolean') {
            quizAttemptedCount += 1
            if (sub.isCorrect) quizCorrectCount += 1
          }
        }
      })

      if (doneInLesson === qs.length) {
        completedSet.add(lKey)
      }
      totalFraction += doneInLesson / qs.length
    } else {
      totalFraction += completedSet.has(lKey) ? 1 : 0
    }
  }

  const totalLessonsCount = lessons.length
  const completedLessonsCount = lessons.filter((l) => completedSet.has(String(l.id))).length
  const completionPercent =
    totalLessonsCount > 0 ? Math.min(100, Math.round((totalFraction / totalLessonsCount) * 100)) : 0

  return {
    completedLessonIds: Array.from(completedSet),
    questionSubmissions: submissions,
    completionPercent,
    completedLessonsCount,
    totalLessonsCount,
    completedQuestionsCount,
    totalQuestionsCount,
    quizCorrectCount,
    quizAttemptedCount,
  }
}

export interface StudentProgressInput {
  action: 'submit_question' | 'toggle_lesson' | 'set_last_lesson' | 'sync_legacy'
  lessonId?: string | number
  questionKey?: string
  selectedOption?: string
  answerText?: string
  markDone?: boolean
  completedLessonIds?: Array<string | number>
  practiceProgress?: Record<string, string[]>
}

export async function updateStudentCourseProgress(
  payload: Payload,
  user: { id: number; email?: string; name?: string },
  courseIdOrEnrollmentId: string | number,
  input: StudentProgressInput,
) {
  const email = (user.email || '').trim().toLowerCase()
  const orFilter: any[] = [{ student: { equals: user.id } }]
  if (email) orFilter.push({ studentEmail: { equals: email } })

  const enrollmentsRes = await api(payload).find({
    collection: 'course-enrollments',
    where: { and: [{ paymentStatus: { equals: 'paid' } }, { or: orFilter }] },
    limit: 200,
    depth: 1,
    overrideAccess: true,
  })

  const targetKey = String(courseIdOrEnrollmentId)
  const enrollment = (enrollmentsRes.docs as Doc[]).find((e) => {
    const cid = typeof e.course === 'object' && e.course !== null ? String(e.course.id) : String(e.course || '')
    return cid === targetKey || String(e.id) === targetKey
  })

  if (!enrollment) {
    throw new ServiceError('Enrolled course not found for this student.', 404)
  }

  const courseObj = typeof enrollment.course === 'object' && enrollment.course !== null ? enrollment.course : null
  const skillCourseId = courseObj ? String(courseObj.id) : String(enrollment.course || '')

  const studyCoursesRes = await api(payload).find({
    collection: 'study-courses',
    limit: 500,
    pagination: false,
    depth: 0,
    overrideAccess: true,
  })

  const studyNames = new Set<string>()
  if (courseObj?.studyCourseName) studyNames.add(norm(String(courseObj.studyCourseName)))
  for (const sc of studyCoursesRes.docs as Doc[]) {
    if (Array.isArray(sc.linkedSkillCourseIds) && sc.linkedSkillCourseIds.map(String).includes(skillCourseId)) {
      if (sc.courseName) studyNames.add(norm(String(sc.courseName)))
    }
  }

  const lessons: Doc[] = []
  if (studyNames.size > 0) {
    const { docs: materialDocs } = await findDocs(
      payload,
      [{ track: { equals: 'course' } }, { status: { equals: 'published' } }],
      { limit: 2000, pagination: false, select: undefined },
    )
    const matched = (materialDocs as Doc[]).filter((m) => m.courseName && studyNames.has(norm(String(m.courseName))))
    matched.sort(byChapter)
    lessons.push(...matched)
  }

  const completedSet = new Set<string>(
    Array.isArray(enrollment.completedLessonIds) ? enrollment.completedLessonIds.map(String) : [],
  )
  const submissions: QuestionSubmissionsMap =
    enrollment.questionSubmissions &&
    typeof enrollment.questionSubmissions === 'object' &&
    !Array.isArray(enrollment.questionSubmissions)
      ? JSON.parse(JSON.stringify(enrollment.questionSubmissions))
      : {}

  let lastLessonId = enrollment.lastLessonId ? String(enrollment.lastLessonId) : null
  const nowIso = new Date().toISOString()

  if (input.action === 'set_last_lesson' && input.lessonId !== undefined) {
    lastLessonId = String(input.lessonId)
  } else if (input.action === 'toggle_lesson' && input.lessonId !== undefined) {
    const lKey = String(input.lessonId)
    lastLessonId = lKey
    if (completedSet.has(lKey)) {
      completedSet.delete(lKey)
    } else {
      completedSet.add(lKey)
    }
  } else if (input.action === 'sync_legacy') {
    if (Array.isArray(input.completedLessonIds)) {
      for (const lid of input.completedLessonIds) completedSet.add(String(lid))
    }
    if (input.practiceProgress && typeof input.practiceProgress === 'object') {
      for (const [lid, qKeys] of Object.entries(input.practiceProgress)) {
        if (!Array.isArray(qKeys)) continue
        const lessonDoc = lessons.find((l) => String(l.id) === String(lid))
        const qs: any[] = Array.isArray(lessonDoc?.questions) ? lessonDoc.questions : []
        if (!submissions[lid]) submissions[lid] = {}
        for (const qk of qKeys) {
          if (submissions[lid][qk]) continue
          const idxFromKey = qk.startsWith('q_') ? Number(qk.slice(2)) : -1
          const qObj =
            qs.find((pq, idx) => (pq?.id ? String(pq.id) : `q_${idx}`) === qk) ??
            (idxFromKey >= 0 ? qs[idxFromKey] : null)
          const qType = (qObj?.type === 'long' || qObj?.type === 'short' ? qObj.type : 'mcq') as 'mcq' | 'short' | 'long'
          submissions[lid][qk] = {
            type: qType,
            status: 'completed',
            submittedAt: nowIso,
          }
        }
      }
    }
  } else if (input.action === 'submit_question') {
    if (input.lessonId === undefined || !input.questionKey) {
      throw new ServiceError('lessonId and questionKey are required.', 400)
    }
    const lKey = String(input.lessonId)
    const qKey = String(input.questionKey)
    lastLessonId = lKey

    const lessonDoc = lessons.find((l) => String(l.id) === lKey)
    if (!lessonDoc) {
      throw new ServiceError('Lesson not found in this course.', 404)
    }
    const qs: any[] = Array.isArray(lessonDoc.questions) ? lessonDoc.questions : []
    const qObj = qs.find((pq, idx) => (pq?.id ? String(pq.id) : `q_${idx}`) === qKey)
    if (!qObj) {
      throw new ServiceError('Question not found in this lesson.', 404)
    }

    if (!submissions[lKey]) submissions[lKey] = {}
    const qType = (qObj.type === 'long' || qObj.type === 'short' ? qObj.type : 'mcq') as 'mcq' | 'short' | 'long'

    if (qType === 'short' || qType === 'long') {
      const answerText = String(input.answerText ?? '').trim()
      const minWords = Number(qObj.minWords) > 0 ? Number(qObj.minWords) : qType === 'long' ? 50 : 15
      const wc = countWords(answerText)
      if (wc < minWords) {
        throw new ServiceError(
          `Minimum ${minWords} words required (currently ${wc} words).`,
          400,
        )
      }
      submissions[lKey][qKey] = {
        type: qType,
        status: 'completed',
        answerText,
        wordCount: wc,
        minWords,
        submittedAt: nowIso,
      }
    } else {
      const mcqMode = qObj.mcqMode === 'dynamic' ? 'dynamic' : 'static'
      if (mcqMode === 'dynamic' || input.selectedOption !== undefined) {
        const chosen = String(input.selectedOption ?? '').trim()
        if (!chosen) {
          throw new ServiceError('Please select an option first.', 400)
        }
        const isCorrect = isMcqOptionCorrect(qObj, chosen)
        submissions[lKey][qKey] = {
          type: 'mcq',
          mcqMode,
          status: 'completed',
          selectedOption: chosen,
          isCorrect,
          submittedAt: nowIso,
        }
      } else if (input.markDone === false) {
        delete submissions[lKey][qKey]
      } else {
        submissions[lKey][qKey] = {
          type: 'mcq',
          mcqMode: 'static',
          status: 'completed',
          submittedAt: nowIso,
        }
      }
    }
  }

  const stats = computeEnrollmentProgressStats(lessons, Array.from(completedSet), submissions)
  const completedAt =
    stats.completionPercent === 100
      ? enrollment.completedAt || nowIso
      : null

  await api(payload).update({
    collection: 'course-enrollments',
    id: enrollment.id,
    data: {
      completedLessonIds: stats.completedLessonIds,
      questionSubmissions: stats.questionSubmissions,
      completionPercent: stats.completionPercent,
      completedLessonsCount: stats.completedLessonsCount,
      totalLessonsCount: stats.totalLessonsCount,
      completedQuestionsCount: stats.completedQuestionsCount,
      totalQuestionsCount: stats.totalQuestionsCount,
      quizCorrectCount: stats.quizCorrectCount,
      quizAttemptedCount: stats.quizAttemptedCount,
      lastLessonId,
      lastActivityAt: nowIso,
      completedAt,
    },
    overrideAccess: true,
  })

  return {
    enrollmentId: enrollment.id,
    courseId: skillCourseId,
    ...stats,
    lastLessonId,
    lastActivityAt: nowIso,
    completedAt,
  }
}
