import type { CollectionConfig } from 'payload'
import { canRead, canWrite } from '@/lib/permissions'

/** Student purchases & enrollments for SkillCourses with purchase date, expiry date, and Razorpay tracking. */
export const CourseEnrollments: CollectionConfig = {
  slug: 'course-enrollments',
  admin: { useAsTitle: 'studentEmail', defaultColumns: ['course', 'studentEmail', 'paymentStatus', 'status', 'expiresAt'] },
  access: {
    // Enrollments decide course access and certificates: students read only their own and never write directly.
    // Checkout and progress go through services (overrideAccess).
    read: ({ req: { user } }) => {
      if (!user) return false
      return canRead(user, 'courses') || { student: { equals: user.id } }
    },
    create: ({ req: { user } }) => canWrite(user, 'courses'),
    update: ({ req: { user } }) => canWrite(user, 'courses'),
    delete: ({ req: { user } }) => canWrite(user, 'courses'),
  },
  fields: [
    { name: 'course', type: 'relationship', relationTo: 'skill-courses' as any, required: true, index: true },
    { name: 'student', type: 'relationship', relationTo: 'users', index: true },
    { name: 'studentName', type: 'text', required: true, maxLength: 120 },
    { name: 'studentEmail', type: 'text', required: true, index: true, maxLength: 160 },
    { name: 'studentPhone', type: 'text', maxLength: 30 },
    { name: 'studentCity', type: 'text', maxLength: 100 },
    { name: 'notes', type: 'textarea', maxLength: 400 },
    { name: 'paymentToken', type: 'text', unique: true, index: true, maxLength: 80 },
    { name: 'planName', type: 'text', maxLength: 80 },
    { name: 'durationLabel', type: 'text', maxLength: 80 },
    { name: 'amountPaid', type: 'number', defaultValue: 0, min: 0 },
    { name: 'currency', type: 'text', defaultValue: 'INR', maxLength: 10 },
    {
      name: 'paymentStatus',
      type: 'select',
      defaultValue: 'pending',
      options: [
        { label: 'Pending', value: 'pending' },
        { label: 'Paid', value: 'paid' },
        { label: 'Failed', value: 'failed' },
        { label: 'Refunded', value: 'refunded' },
      ],
      index: true,
    },
    {
      name: 'paymentGateway',
      type: 'select',
      defaultValue: 'razorpay',
      options: [
        { label: 'Razorpay', value: 'razorpay' },
        { label: 'Manual', value: 'manual' },
      ],
    },
    { name: 'razorpayOrderId', type: 'text', index: true, maxLength: 100 },
    { name: 'razorpayPaymentId', type: 'text', index: true, maxLength: 100 },
    { name: 'razorpaySignature', type: 'text', maxLength: 200 },
    { name: 'purchasedAt', type: 'date', index: true },
    { name: 'expiresAt', type: 'date', index: true },
    {
      name: 'status',
      type: 'select',
      defaultValue: 'active',
      options: [
        { label: 'Active', value: 'active' },
        { label: 'Expired', value: 'expired' },
        { label: 'Cancelled', value: 'cancelled' },
      ],
      index: true,
    },
    // Student Course Progress & Interactive Question Tracking (persisted in DB)
    { name: 'completedLessonIds', type: 'json' },
    { name: 'questionSubmissions', type: 'json' },
    { name: 'completionPercent', type: 'number', defaultValue: 0, min: 0, max: 100 },
    { name: 'completedLessonsCount', type: 'number', defaultValue: 0, min: 0 },
    { name: 'totalLessonsCount', type: 'number', defaultValue: 0, min: 0 },
    { name: 'completedQuestionsCount', type: 'number', defaultValue: 0, min: 0 },
    { name: 'totalQuestionsCount', type: 'number', defaultValue: 0, min: 0 },
    { name: 'quizCorrectCount', type: 'number', defaultValue: 0, min: 0 },
    { name: 'quizAttemptedCount', type: 'number', defaultValue: 0, min: 0 },
    { name: 'lastLessonId', type: 'text', maxLength: 60 },
    { name: 'lastActivityAt', type: 'date' },
    { name: 'completedAt', type: 'date' },
    // Set when staff refuse a certificate; cleared when one is issued.
    { name: 'certificateRejectedAt', type: 'date' },
    { name: 'certificateRejectionReason', type: 'textarea', maxLength: 500 },
    { name: 'reviewToken', type: 'text', unique: true, index: true, maxLength: 80 },
    { name: 'isTestRecord', type: 'checkbox', defaultValue: false, index: true },
  ],
}
