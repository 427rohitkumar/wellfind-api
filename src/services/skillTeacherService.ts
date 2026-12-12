import type { Payload } from 'payload'
import type { AuthUserRecord } from '@/lib/api'
import { getMailConfig } from '@/lib/mail/config'
import { generateTemporaryPassword, MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from '@/lib/passwords'
import { isValidEmail } from '@/lib/studentValidation'
import { sendTemplatedEmail } from '@/services/mailService'
import { ServiceError } from '@/services/studentService'
import { findTeacherProfileForUser } from '@/services/teacherAllocationService'

export interface EnrollSkillTeacherInput {
  name?: string
  email?: string
  mobile?: string
  gender?: string
  primarySubject?: string
  qualification?: string
  experienceYears?: number
  skillTrack?: 'IT' | 'Non-IT' | 'Both'
  skills?: string[] | string
  locality?: string
  teachingModes?: string[]
  about?: string
  assignedSkillCourseIds?: Array<number | string>
  password?: string
}

function normalizeSkills(raw: string[] | string | undefined, fallbackSubject: string): string[] {
  if (Array.isArray(raw)) {
    return raw.map((s) => String(s || '').trim()).filter(Boolean)
  }
  if (typeof raw === 'string' && raw.trim()) {
    return raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  }
  return fallbackSubject
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}

/**
 * Enrolls a Skill-Based Teacher directly on the Teachers module (bypassing home-tuition
 * enquiries and waiving registration fees), creates their `teacher` login account,
 * emails login credentials, and assigns selected Skill Courses.
 */
export async function enrollSkillTeacher(
  payload: Payload,
  body: EnrollSkillTeacherInput,
  admin: AuthUserRecord,
) {
  const name = String(body.name || '').trim()
  if (!name) {
    throw new ServiceError('Teacher full name is required.', 400, [
      { field: 'name', message: 'Full name is required.' },
    ])
  }

  const rawEmail = String(body.email || '').trim().toLowerCase()
  if (!isValidEmail(rawEmail)) {
    throw new ServiceError('A valid email address is required.', 400, [
      { field: 'email', message: 'Enter a valid email address.' },
    ])
  }

  const mobile = String(body.mobile || '').trim()
  if (!mobile || mobile.replace(/\D/g, '').length < 10) {
    throw new ServiceError('A valid 10-digit mobile number is required.', 400, [
      { field: 'mobile', message: 'Enter a valid mobile number.' },
    ])
  }

  const qualification = String(body.qualification || '').trim()
  if (!qualification) {
    throw new ServiceError('Highest qualification is required.', 400, [
      { field: 'qualification', message: 'Qualification is required.' },
    ])
  }

  const skillsList = normalizeSkills(body.skills, String(body.primarySubject || ''))
  const primarySubject =
    String(body.primarySubject || '').trim() || skillsList.join(', ') || 'Skill-Based Instruction'

  let password: string
  let passwordGenerated = false
  if (!body.password || !String(body.password).trim()) {
    password = generateTemporaryPassword()
    passwordGenerated = true
  } else {
    const rawPass = String(body.password)
    if (rawPass.length < MIN_PASSWORD_LENGTH || rawPass.length > MAX_PASSWORD_LENGTH) {
      throw new ServiceError(
        `Password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters.`,
        400,
        [{ field: 'password', message: `Use ${MIN_PASSWORD_LENGTH}-${MAX_PASSWORD_LENGTH} characters.` }],
      )
    }
    password = rawPass
  }

  // Check duplicate email in users
  const existingUser = await (payload as any).find({
    collection: 'users',
    where: { email: { equals: rawEmail } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  if (existingUser.docs.length > 0) {
    throw new ServiceError('An account with this email already exists.', 409, [
      { field: 'email', message: 'This email is already registered.' },
    ])
  }

  // Check duplicate phone in users
  const digits = mobile.replace(/\D/g, '')
  const tail10 = digits.length >= 10 ? digits.slice(-10) : digits
  const existingPhone = await (payload as any).find({
    collection: 'users',
    where: {
      or: [
        { phone: { equals: mobile } },
        ...(tail10.length === 10 ? [{ phone: { like: tail10 } }] : []),
      ],
    },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  if (existingPhone.docs.length > 0) {
    throw new ServiceError('An account with this mobile number already exists.', 409, [
      { field: 'mobile', message: 'This mobile number is already registered.' },
    ])
  }

  // 1. Create teacher login user
  const user = (await (payload as any).create({
    collection: 'users',
    data: {
      email: rawEmail,
      password,
      role: 'teacher',
      status: 'active',
      fullName: name,
      phone: mobile,
      ...(body.gender ? { gender: body.gender } : {}),
    },
    overrideAccess: true,
    context: { skipAccountMail: true },
  })) as Record<string, any>

  // 2. Create approved Skill-Based TeacherProfile (registration fee waived / not applicable)
  const assignedIds = Array.isArray(body.assignedSkillCourseIds)
    ? body.assignedSkillCourseIds.map((id) => Number(id) || String(id))
    : []

  const modesList = Array.isArray(body.teachingModes)
    ? body.teachingModes.map((m) => String(m || '').trim()).filter(Boolean)
    : []
  const availabilityLabel = modesList.length > 0 ? modesList.join(', ') : 'Fully Online'

  const teacher = (await (payload as any).create({
    collection: 'teacher-profiles',
    data: {
      name,
      email: rawEmail,
      mobile,
      gender: body.gender || undefined,
      primarySubject,
      qualification,
      experienceYears: Number(body.experienceYears || 0),
      classLevels: body.skillTrack ? `${body.skillTrack} Skill Courses` : 'Skill Courses',
      locality: String(body.locality || '').trim() || 'Patna',
      availability: availabilityLabel,
      about: String(body.about || '').trim() || undefined,
      user: user.id,
      approvedBy: admin.id,
      approvedAt: new Date().toISOString(),
      approvalStatus: 'approved',
      teacherCategory: 'skill_based',
      skillTrack: body.skillTrack || 'IT',
      skills: skillsList,
      assignedSkillCourseIds: assignedIds,
      registrationFee: {
        status: 'waived',
        amount: 0,
        currency: 'INR',
        year: '2026–2027',
        paymentDate: 'Not Applicable',
        transactionRef: 'SKILL-TEACHER-WAIVED',
        recoveryMode: 'none',
        deductedAmount: 0,
        isTestModePayment: false,
      },
      kyc: {
        status: 'verified',
        aadhaarStatus: 'Admin Verified',
        qualificationStatus: 'Admin Verified',
      },
      account: {
        status: 'active',
      },
    },
    overrideAccess: true,
  })) as Record<string, any>

  // 3. Email login credentials to the teacher
  const sentResult = await sendTemplatedEmail({
    payload,
    template: 'teacher_welcome',
    to: rawEmail,
    toName: name,
    data: { name, email: rawEmail, password, loginUrl: getMailConfig().teacherPortalUrl },
    relatedType: 'teacher-profile',
    relatedId: teacher.id,
  })

  return {
    teacher,
    credentials: {
      email: rawEmail,
      password,
      passwordGenerated,
    },
    email: {
      sent: sentResult.ok,
      error: sentResult.ok ? null : sentResult.error ?? 'Email could not be sent.',
    },
  }
}

/**
 * Assigns or updates Skill Courses for any approved teacher (both skill_based and normal teachers).
 */
export async function assignTeacherToSkillCourses(
  payload: Payload,
  teacherId: number | string,
  courseIds: Array<number | string>,
) {
  const existing = await (payload as any).findByID({
    collection: 'teacher-profiles',
    id: teacherId,
    depth: 0,
    disableErrors: true,
    overrideAccess: true,
  })
  if (!existing) {
    throw new ServiceError('Teacher profile not found.', 404)
  }

  const normalizedIds = Array.from(
    new Set(
      (Array.isArray(courseIds) ? courseIds : [])
        .map((id) => (Number.isFinite(Number(id)) ? Number(id) : String(id)))
        .filter(Boolean),
    ),
  )

  const updated = await (payload as any).update({
    collection: 'teacher-profiles',
    id: teacherId,
    data: {
      assignedSkillCourseIds: normalizedIds,
    },
    overrideAccess: true,
  })

  return updated
}

/**
 * Fetches the logged-in teacher's assigned Skill Courses along with lesson & student counts.
 */
export async function getMyAssignedSkillCourses(payload: Payload, userId: number) {
  const profile = await findTeacherProfileForUser(payload, userId)
  if (!profile) {
    return {
      teacherCategory: 'normal',
      skillTrack: null,
      skills: [],
      assignedCourses: [],
    }
  }

  const assignedIds = Array.isArray(profile.assignedSkillCourseIds)
    ? profile.assignedSkillCourseIds.map(String)
    : []

  if (assignedIds.length === 0) {
    return {
      teacherCategory: profile.teacherCategory || 'normal',
      skillTrack: profile.skillTrack || null,
      skills: Array.isArray(profile.skills) ? profile.skills : [],
      assignedCourses: [],
    }
  }

  const [coursesRes, enrollmentsRes, materialsRes] = await Promise.all([
    (payload as any).find({
      collection: 'skill-courses',
      limit: 200,
      depth: 0,
      overrideAccess: true,
    }),
    (payload as any).find({
      collection: 'course-enrollments',
      where: { paymentStatus: { equals: 'paid' } },
      limit: 5000,
      depth: 0,
      overrideAccess: true,
    }),
    (payload as any).find({
      collection: 'study-materials',
      where: { and: [{ track: { equals: 'course' } }, { status: { equals: 'published' } }] },
      limit: 2000,
      pagination: false,
      select: { courseName: true },
      overrideAccess: true,
    }),
  ])

  const assignedSet = new Set(assignedIds)
  const studentCounts = new Map<string, number>()
  for (const e of enrollmentsRes.docs as any[]) {
    const cid = typeof e.course === 'object' && e.course !== null ? String(e.course.id) : String(e.course || '')
    if (!cid) continue
    studentCounts.set(cid, (studentCounts.get(cid) || 0) + 1)
  }

  const lessonCounts = new Map<string, number>()
  for (const m of materialsRes.docs as any[]) {
    if (!m.courseName) continue
    const k = String(m.courseName).trim().toLowerCase()
    lessonCounts.set(k, (lessonCounts.get(k) || 0) + 1)
  }

  const assignedCourses = (coursesRes.docs as any[])
    .filter((c) => assignedSet.has(String(c.id)))
    .map((c) => {
      const studyKey = c.studyCourseName ? String(c.studyCourseName).trim().toLowerCase() : ''
      return {
        id: c.id,
        title: c.title,
        subtitle: c.subtitle || '',
        slug: c.slug,
        category: c.category,
        mainCategory: c.mainCategory || 'IT',
        skillLevel: c.skillLevel || 'Beginner',
        thumbnail: c.thumbnail || '',
        durationLabel: c.durationLabel || 'Lifetime Access',
        hardwareReq: c.hardwareReq || '',
        status: c.status || 'published',
        studyCourseName: c.studyCourseName || '',
        lessonCount: studyKey ? lessonCounts.get(studyKey) || 0 : 0,
        enrolledStudents: studentCounts.get(String(c.id)) || 0,
        updatedAt: c.updatedAt,
      }
    })

  return {
    teacherCategory: profile.teacherCategory || 'normal',
    skillTrack: profile.skillTrack || null,
    skills: Array.isArray(profile.skills) ? profile.skills : [],
    assignedCourses,
  }
}
