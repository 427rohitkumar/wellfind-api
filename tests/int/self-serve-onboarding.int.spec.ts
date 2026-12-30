import { getPayload } from 'payload'
import config from '@/payload.config'
import { describe, it, beforeAll, afterAll, expect } from 'vitest'
import { sendPhoneOtp, verifyPhoneOtp } from '@/services/phoneAuthService'
import { createTeacherPlanOrder, verifyTeacherPlanPayment } from '@/services/teacherPlanService'
import { getTeachersForParentMap } from '@/services/teacherMapService'

let payload: any

const TEACHER_PHONE = '+919876543210'
const PARENT_PHONE = '+919876543211'

let teacherUser: any
let parentUser: any
let teacherProfile: any
let parentRequirement: any
let demoRequest: any

describe('Self-Serve Onboarding, Fee Matrix, Teacher Map & Demo Request Flow', () => {
  beforeAll(async () => {
    const payloadConfig = await config
    payload = await getPayload({ config: payloadConfig })

    // Clean any leftover records from previous interrupted runs
    await payload.delete({ collection: 'demo-requests', where: { status: { in: ['pending', 'accepted', 'declined', 'cancelled'] } }, overrideAccess: true }).catch(() => undefined)
    await payload.delete({ collection: 'teacher-profiles', where: { mobile: { equals: TEACHER_PHONE } }, overrideAccess: true }).catch(() => undefined)
    await payload.delete({ collection: 'student-enquiries', where: { phoneNumber: { equals: PARENT_PHONE } }, overrideAccess: true }).catch(() => undefined)
    await payload.delete({ collection: 'users', where: { phone: { in: [TEACHER_PHONE, PARENT_PHONE] } }, overrideAccess: true }).catch(() => undefined)
  })

  afterAll(async () => {
    if (demoRequest?.id) {
      await payload.delete({ collection: 'demo-requests', id: demoRequest.id, overrideAccess: true }).catch(() => undefined)
    }
    if (teacherProfile?.id) {
      await payload.delete({ collection: 'teacher-profiles', id: teacherProfile.id, overrideAccess: true }).catch(() => undefined)
    }
    if (parentRequirement?.id) {
      await payload.delete({ collection: 'student-enquiries', id: parentRequirement.id, overrideAccess: true }).catch(() => undefined)
    }
    for (const u of [teacherUser, parentUser]) {
      if (u?.id) {
        await payload.delete({ collection: 'users', id: u.id, overrideAccess: true }).catch(() => undefined)
      }
    }
  })

  it('onboards a Teacher via Phone OTP (1234), saves classFeeMatrix & schedule, and activates 6-month ₹299 plan', async () => {
    const sendRes = await sendPhoneOtp(payload, TEACHER_PHONE)
    expect(sendRes.isNewUser).toBe(true)
    expect(sendRes.mode).toBe('static')

    const step1: any = await verifyPhoneOtp(payload, { phone: TEACHER_PHONE, otp: '1234' })
    expect(step1.needsRole).toBe(true)
    expect(step1.signupToken).toBeTruthy()

    const step2: any = await verifyPhoneOtp(payload, {
      phone: TEACHER_PHONE,
      signupToken: step1.signupToken,
      role: 'teacher',
      fullName: 'Ravi Kumar',
    })
    expect(step2.token).toBeTruthy()
    expect(step2.user?.role).toBe('teacher')
    teacherUser = step2.user

    teacherProfile = await payload.create({
      collection: 'teacher-profiles',
      data: {
        name: 'Ravi Kumar',
        email: teacherUser.email,
        mobile: TEACHER_PHONE,
        gender: 'male',
        qualification: 'B.Tech / B.E.',
        experienceYears: '3–4 years',
        primarySubject: 'Mathematics, Science',
        classLevels: 'Class 4, Class 5',
        boards: 'CBSE, ICSE',
        availability: 'Evening',
        teachingSchedule: 'mon_fri',
        classFeeMatrix: [
          { studentClass: 'Class 4', board: 'CBSE', monthlyFee: 3500 },
          { studentClass: 'Class 5', board: 'CBSE', monthlyFee: 4000 },
        ],
        locality: 'Boring Road',
        latitude: 25.6127,
        longitude: 85.1157,
        serviceRadiusKm: 5,
        planType: '6_months',
        user: teacherUser.id,
      },
      overrideAccess: true,
    })

    const order = await createTeacherPlanOrder(payload, teacherUser, '6_months')
    expect(order.amountInr).toBe(299)

    const activated = await verifyTeacherPlanPayment(payload, teacherUser, {
      planType: '6_months',
      orderId: order.orderId,
      paymentId: 'test_pay_001',
    })
    expect(activated.profile.isLiveOnMap).toBe(true)
    expect(activated.profile.approvalStatus).toBe('approved')
  })

  it('onboards a Parent via Phone OTP (1234), finds exact-match Teacher within 2.5 km, and books + accepts Demo', async () => {
    const sendRes = await sendPhoneOtp(payload, PARENT_PHONE)
    expect(sendRes.isNewUser).toBe(true)

    const step1: any = await verifyPhoneOtp(payload, { phone: PARENT_PHONE, otp: '1234' })
    const step2: any = await verifyPhoneOtp(payload, {
      phone: PARENT_PHONE,
      signupToken: step1.signupToken,
      role: 'student',
      fullName: 'Anita Devi',
    })
    expect(step2.user?.role).toBe('student')
    parentUser = step2.user

    const authCheck = await payload.auth({
      headers: new Headers({ Authorization: `Bearer ${step2.token}` }),
    })
    expect(authCheck.user?.id).toBe(parentUser.id)

    parentRequirement = await payload.create({
      collection: 'student-enquiries',
      data: {
        name: 'Anita Devi',
        phoneNumber: PARENT_PHONE,
        studentClass: 'Class 4',
        board: 'CBSE',
        lookingFor: 'child',
        subjects: [{ subject: 'Mathematics' }],
        preferredTiming: 'Evening',
        locality: 'Boring Canal Road',
        latitude: 25.6145,
        longitude: 85.1202,
        budgetRange: '₹2,500 – ₹4,000 / month',
        agreedToPolicy: true,
        parentUser: parentUser.id,
      },
      overrideAccess: true,
    })

    const map = await getTeachersForParentMap(payload, parentUser, { radiusKm: 2.5 })
    expect(map.teachers.length).toBeGreaterThanOrEqual(1)
    const found = map.teachers.find(t => t.id === teacherProfile.id)
    expect(found).toBeDefined()
    expect(found!.distanceKm).toBeLessThanOrEqual(2.5)
    expect(found!.isExactMatch).toBe(true)
    expect(found!.matchedMonthlyFee).toBe(3500)
    expect(found!.teachingSchedule).toBe('mon_fri')
    expect(found!.availabilityColor).toBe('green')

    demoRequest = await payload.create({
      collection: 'demo-requests',
      data: {
        parentUser: parentUser.id,
        requirement: parentRequirement.id,
        teacher: teacherProfile.id,
        teacherUser: teacherUser.id,
        status: 'pending',
        preferredSlot: 'Evening',
      },
      overrideAccess: true,
    })
    expect(demoRequest.status).toBe('pending')

    const accepted = await payload.update({
      collection: 'demo-requests',
      id: demoRequest.id,
      data: { status: 'accepted', respondedAt: new Date().toISOString() },
      overrideAccess: true,
    })
    expect(accepted.status).toBe('accepted')
  })
})
