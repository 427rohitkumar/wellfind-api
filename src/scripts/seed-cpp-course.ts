/**
 * Idempotent seed script for "C++ Tutorial for Beginner" (3 Months Access) + dummy student enrollments.
 * Run only after migration 20261207_040000_skill_courses_and_enrollments is applied:
 *   npx tsx src/scripts/seed-cpp-course.ts
 */
import { getPayload } from 'payload'
import config from '@/payload.config'

async function main() {
  const payload = await getPayload({ config })
  const api = payload as any

  const slug = 'cpp-tutorial-for-beginner'
  const existing = await api.find({
    collection: 'skill-courses',
    where: { slug: { equals: slug } },
    limit: 1,
    overrideAccess: true,
  })

  const courseData = {
    title: 'C++ Tutorial for Beginner',
    subtitle:
      'Learn C++ from scratch: variables, loops, functions, pointers, Object-Oriented Programming (OOP), and STL with hands-on coding exercises.',
    slug,
    category: 'Coding & Programming',
    domain: 'Software & Systems Engineering',
    skillLevel: 'Beginner',
    instructorName: 'Er. Rakesh Sharma',
    instructorBio:
      'Systems Engineer & CS Educator with 7+ years mentoring beginners in C, C++, OOP, and problem solving.',
    thumbnail: 'https://images.unsplash.com/photo-1515879218367-8466d910aaa4?auto=format&fit=crop&w=900&q=80',
    toolsCovered: ['VS Code', 'GCC / G++ Compiler', 'GDB Debugger', 'C++17 / STL'],
    hardwareReq: 'Any Laptop or Desktop with min 4GB RAM (Windows / Mac / Linux)',
    certificateIncluded: true,
    highlights: [
      'Complete beginner-friendly C++ foundation — no prior coding experience needed.',
      'Master variables, conditionals, loops, arrays, strings, and functions.',
      'Deep dive into pointers, references, memory management, and OOP concepts.',
      'Practical problem-solving using Standard Template Library (STL) vectors & maps.',
      '3 Months structured access with Certificate of Completion.',
    ],
    studyCourseName: 'C++ Tutorial for Beginner',
    planName: '3 Months Starter Plan',
    durationLabel: '3 Months Access',
    validityDays: 90,
    regularPrice: 2999,
    salePrice: 999,
    razorpayEnabled: true,
    status: 'published',
  }

  const course = existing.docs[0]
    ? await api.update({ collection: 'skill-courses', id: existing.docs[0].id, data: courseData, overrideAccess: true })
    : await api.create({ collection: 'skill-courses', data: courseData, overrideAccess: true })

  const existingEnrollments = await api.find({
    collection: 'course-enrollments',
    where: { course: { equals: course.id } },
    limit: 1,
    overrideAccess: true,
  })

  if (existingEnrollments.docs.length === 0) {
    const dummyStudents = [
      {
        studentName: 'Aarav Kumar',
        studentEmail: 'aarav.kumar@example.com',
        studentPhone: '+91 98350 11223',
        purchasedAt: '2026-11-15T10:30:00.000Z',
        expiresAt: '2027-02-13T10:30:00.000Z',
        razorpayPaymentId: 'pay_Q1cppDemo001',
        status: 'active',
      },
      {
        studentName: 'Ananya Verma',
        studentEmail: 'ananya.verma@example.com',
        studentPhone: '+91 98350 44556',
        purchasedAt: '2026-11-28T14:15:00.000Z',
        expiresAt: '2027-02-26T14:15:00.000Z',
        razorpayPaymentId: 'pay_Q1cppDemo002',
        status: 'active',
      },
      {
        studentName: 'Sneha Gupta',
        studentEmail: 'sneha.gupta@example.com',
        studentPhone: '+91 98350 99001',
        purchasedAt: '2026-08-20T11:00:00.000Z',
        expiresAt: '2026-11-18T11:00:00.000Z',
        razorpayPaymentId: 'pay_Q1cppDemo004',
        status: 'expired',
      },
    ]

    for (const s of dummyStudents) {
      await api.create({
        collection: 'course-enrollments',
        data: {
          course: course.id,
          studentName: s.studentName,
          studentEmail: s.studentEmail,
          studentPhone: s.studentPhone,
          planName: '3 Months Starter Plan',
          durationLabel: '3 Months Access',
          amountPaid: 999,
          currency: 'INR',
          paymentStatus: 'paid',
          paymentGateway: 'razorpay',
          razorpayPaymentId: s.razorpayPaymentId,
          purchasedAt: s.purchasedAt,
          expiresAt: s.expiresAt,
          status: s.status,
        },
        overrideAccess: true,
      })
    }
  }

  console.log(`Seeded course "${course.title}" (ID: ${course.id})`)
  process.exit(0)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
