import type { Payload } from 'payload'
import type { AuthUserRecord } from '@/lib/api'
import { getMailConfig } from '@/lib/mail/config'
import { generateTemporaryPassword, MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from '@/lib/passwords'
import { isValidEmail, isValidPhoneNumber, normalizePhoneNumber } from '@/lib/studentValidation'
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

export interface AdminTeacherConfigInput {
  teacherCategory?: 'normal' | 'skill_based'
  skillTrack?: 'IT' | 'Non-IT' | 'Both'
  skills?: string[] | string
  assignedSkillCourseIds?: Array<number | string>
}

/**
 * Ensures an admin/staff user who has been assigned the `teacher` role has an approved
 * `teacher-profiles` record configured as either `normal` or `skill_based` (with track,
 * skill roles, and optional assigned skill courses).
 */
export async function syncAdminTeacherProfile(
  payload: Payload,
  targetUser: { id: number | string; email?: string; fullName?: string; phone?: string },
  adminId: number | string,
  teacherConfig: AdminTeacherConfigInput,
  waiveRegistrationFee?: boolean,
) {
  const teacherCategory = teacherConfig.teacherCategory === 'skill_based' ? 'skill_based' : 'normal'
  const skillTrack =
    teacherConfig.skillTrack === 'Non-IT' || teacherConfig.skillTrack === 'Both'
      ? teacherConfig.skillTrack
      : 'IT'
  const skillsList = normalizeSkills(teacherConfig.skills, '')
  const assignedIds = Array.isArray(teacherConfig.assignedSkillCourseIds)
    ? teacherConfig.assignedSkillCourseIds
        .map((id) => Number(id))
        .filter((n) => Number.isFinite(n) && n > 0)
    : undefined

  const existingRes = await (payload as any).find({
    collection: 'teacher-profiles',
    where: { user: { equals: targetUser.id } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const existing = existingRes.docs?.[0] as Record<string, any> | undefined

  if (existing) {
    const updateData: Record<string, unknown> = {
      teacherCategory,
    }
    if (teacherCategory === 'skill_based') {
      updateData.skillTrack = skillTrack
      updateData.skills = skillsList
      if (assignedIds !== undefined) {
        updateData.assignedSkillCourseIds = assignedIds
      }
      if (skillsList.length > 0) {
        updateData.primarySubject = skillsList.join(', ').slice(0, 200)
      }
    }
    if (waiveRegistrationFee === true || teacherCategory === 'skill_based') {
      const fee = (existing.registrationFee ?? {}) as Record<string, unknown>
      const alreadyDeducted = Number(fee.deductedAmount || 0) > 0
      if (fee.status !== 'paid' && !alreadyDeducted) {
        const oneYearIso = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString()
        updateData.registrationFee = {
          ...fee,
          status: 'waived',
          recoveryMode: 'none',
          paymentDate:
            teacherCategory === 'skill_based' ? 'Not Applicable' : 'Waived (Admin-Teacher)',
          transactionRef:
            teacherCategory === 'skill_based' ? 'SKILL-TEACHER-WAIVED' : 'ADMIN-WAIVED',
          expiresAt:
            typeof fee.expiresAt === 'string' && new Date(fee.expiresAt).getTime() > Date.now()
              ? fee.expiresAt
              : oneYearIso,
          isTestModePayment: false,
        }
      }
    }

    const updated = await (payload as any).update({
      collection: 'teacher-profiles',
      id: existing.id,
      data: updateData,
      overrideAccess: true,
    })
    return updated
  }

  // Create a minimal approved TeacherEnquiry + TeacherProfile so required schema fields are satisfied
  const email = String(targetUser.email || '').trim().toLowerCase()
  const displayName =
    String(targetUser.fullName || '').trim() ||
    (email ? email.split('@')[0] : `Faculty #${targetUser.id}`)
  const rawPhone = normalizePhoneNumber(String(targetUser.phone || '').trim())
  const phone = isValidPhoneNumber(rawPhone) ? rawPhone : '9000000000'
  const primarySubject =
    skillsList.length > 0
      ? skillsList.join(', ').slice(0, 200)
      : teacherCategory === 'skill_based'
        ? 'Skill-Based Instruction'
        : 'General Tuition'

  const enquiry = (await (payload as any).create({
    collection: 'teacher-enquiries',
    data: {
      fullName: displayName.slice(0, 200),
      mobileNumber: phone.slice(0, 20),
      email: email || undefined,
      highestQualification: 'Admin / Staff Faculty',
      teachingExperience: '1+ years',
      primarySubject,
      classLevel: teacherCategory === 'skill_based' ? 'Skill Courses' : 'Classes 1–10',
      teachingLocality: 'Patna',
      preferredAvailability: 'Flexible',
      agreedToPolicy: true,
      applicationStatus: 'approved',
    },
    overrideAccess: true,
  })) as Record<string, any>

  const oneYearIso = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString()
  const shouldWaive = waiveRegistrationFee === true || teacherCategory === 'skill_based'

  return (payload as any).create({
    collection: 'teacher-profiles',
    data: {
      name: displayName.slice(0, 200),
      phoneNumber: phone.slice(0, 20),
      email: email || undefined,
      primarySubject,
      qualification: 'Admin / Staff Faculty',
      classLevel: teacherCategory === 'skill_based' ? `${skillTrack} Skill Courses` : 'Classes 1–10',
      teachingLocality: 'Patna',
      preferredAvailability: 'Flexible',
      teacherEnquiry: enquiry.id,
      user: targetUser.id,
      approvalStatus: 'approved',
      approvedBy: adminId,
      approvedAt: new Date().toISOString(),
      teacherCategory,
      ...(teacherCategory === 'skill_based'
        ? {
            skillTrack,
            skills: skillsList,
            assignedSkillCourseIds: assignedIds ?? [],
          }
        : {}),
      registrationFee: shouldWaive
        ? {
            status: 'waived',
            amount: 0,
            currency: 'INR',
            year: '2026–2027',
            paymentDate:
              teacherCategory === 'skill_based' ? 'Not Applicable' : 'Waived (Admin-Teacher)',
            transactionRef:
              teacherCategory === 'skill_based' ? 'SKILL-TEACHER-WAIVED' : 'ADMIN-WAIVED',
            recoveryMode: 'none',
            deductedAmount: 0,
            expiresAt: oneYearIso,
            isTestModePayment: false,
          }
        : undefined,
    },
    overrideAccess: true,
  })
}
