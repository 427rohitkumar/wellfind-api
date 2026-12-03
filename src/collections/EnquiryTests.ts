import { canRead, canWrite } from '@/lib/permissions'
import type { CollectionConfig } from 'payload'
import { isActiveSuperAdmin } from '@/lib/auth'

export const testModes = ['physical', 'digital'] as const
export type TestMode = (typeof testModes)[number]

export const testStatuses = ['requested', 'scheduled', 'conducted', 'report_ready', 'cancelled'] as const
export type TestStatus = (typeof testStatuses)[number]

export const testPaymentStatuses = ['pending', 'paid', 'waived', 'failed', 'refunded'] as const
export type TestPaymentStatus = (typeof testPaymentStatuses)[number]

/**
 * Wellfind Academic — the optional pre-allocation assessment of a student.
 *
 * Asked for during the enquiry stage (the parent or student chooses to take it; it can be skipped).
 * Two modes: `physical` (an allocated teacher visits, fee ₹99) and `digital` (online quiz, fee ₹49).
 * The result is a general profile (IQ, creativity, academic level and any other scores) used to pick
 * the best teacher and to guide how much effort the teacher should put in.
 *
 * Written through the API (services/enquiryTestService): staff book the test, the allocated teacher
 * enters the result of a physical test.
 */
export const EnquiryTests: CollectionConfig = {
  slug: 'enquiry-tests',
  admin: { useAsTitle: 'mode', defaultColumns: ['studentEnquiry', 'mode', 'status', 'paymentStatus', 'scheduledAt'] },
  access: {
    create: ({ req: { user } }) => canWrite(user, 'tests'),
    read: ({ req: { user } }) => canRead(user, 'tests'),
    update: ({ req: { user } }) => canWrite(user, 'tests'),
    delete: ({ req: { user } }) => canWrite(user, 'tests'),
  },
  fields: [
    { name: 'studentEnquiry', type: 'relationship', relationTo: 'student-enquiries', required: true, index: true },
    { name: 'mode', type: 'select', options: [...testModes], required: true, index: true },
    { name: 'fee', type: 'number', required: true, min: 0, admin: { description: 'Test fee in INR (physical 99, digital 49).' } },
    { name: 'status', type: 'select', options: [...testStatuses], defaultValue: 'requested', required: true, index: true },
    {
      name: 'payment',
      type: 'group',
      fields: [
        { name: 'status', type: 'select', options: [...testPaymentStatuses], defaultValue: 'pending' },
        { name: 'paidAt', type: 'date' },
        { name: 'reference', type: 'text', maxLength: 120 },
        { name: 'note', type: 'text', maxLength: 300 },
        { name: 'paymentToken', type: 'text', maxLength: 64, unique: true, index: true },
        { name: 'razorpayOrderId', type: 'text', maxLength: 80, index: true },
        { name: 'refundedAt', type: 'date' },
        { name: 'refundReason', type: 'text', maxLength: 300 },
      ],
    },
    { name: 'testerSharePercent', type: 'number', min: 0, max: 100 },
    { name: 'testerPayoutPaise', type: 'number', min: 0 },
    { name: 'wellfindSharePaise', type: 'number', min: 0 },
    {
      name: 'testerPayoutStatus',
      type: 'select',
      options: ['pending', 'approved', 'paid', 'cancelled'],
      defaultValue: 'pending',
      index: true,
    },
    { name: 'testerPayoutPaidAt', type: 'date' },
    { name: 'testerPayoutReference', type: 'text', maxLength: 120 },
    { name: 'rateSnapshot', type: 'json' },
    { name: 'tester', type: 'relationship', relationTo: 'users', admin: { description: 'Person who conducts a physical test.' } },
    { name: 'questionPaper', type: 'relationship', relationTo: 'question-papers', admin: { description: 'Assigned question paper for this assessment test.' } },
    {
      name: 'onlineTest',
      type: 'group',
      fields: [
        { name: 'token', type: 'text', maxLength: 64, unique: true, index: true },
        { name: 'accessPin', type: 'text', maxLength: 8 },
        { name: 'generatedAt', type: 'date' },
        { name: 'startedAt', type: 'date' },
        { name: 'submittedAt', type: 'date' },
        {
          name: 'submissionStatus',
          type: 'select',
          options: ['not_started', 'in_progress', 'submitted'],
          defaultValue: 'not_started',
        },
        { name: 'answers', type: 'json' },
        { name: 'subjectiveMarks', type: 'json' },
        { name: 'objectiveScore', type: 'number', min: 0 },
        { name: 'subjectiveScore', type: 'number', min: 0 },
        { name: 'totalScore', type: 'number', min: 0 },
        { name: 'maxScore', type: 'number', min: 0 },
      ],
    },
    { name: 'scheduledAt', type: 'date', index: true },
    { name: 'venue', type: 'text', maxLength: 500, admin: { description: 'Address for a physical test.' } },
    { name: 'schedulingNote', type: 'textarea', maxLength: 1000 },
    { name: 'conductedAt', type: 'date' },
    {
      name: 'report',
      type: 'group',
      fields: [
        { name: 'iqScore', type: 'number', min: 0, max: 100 },
        { name: 'creativityScore', type: 'number', min: 0, max: 100 },
        { name: 'academicScore', type: 'number', min: 0, max: 100 },
        {
          name: 'extraScores',
          type: 'array',
          maxRows: 10,
          admin: { description: 'Other areas the teacher scored, e.g. memory or communication.' },
          fields: [
            { name: 'label', type: 'text', required: true, maxLength: 60 },
            { name: 'score', type: 'number', required: true, min: 0, max: 100 },
          ],
        },
        { name: 'strengths', type: 'textarea', maxLength: 2000 },
        { name: 'improvementAreas', type: 'textarea', maxLength: 2000 },
        { name: 'recommendation', type: 'textarea', maxLength: 2000, admin: { description: 'Guidance for the teacher: focus areas and effort needed.' } },
        { name: 'hoursPerWeek', type: 'number', min: 0, max: 40 },
        { name: 'testerNotes', type: 'textarea', maxLength: 2000 },
        { name: 'reportedAt', type: 'date' },
      ],
    },
    {
      name: 'history',
      type: 'array',
      fields: [
        { name: 'type', type: 'text', required: true, maxLength: 60 },
        { name: 'at', type: 'date' },
        { name: 'by', type: 'relationship', relationTo: 'users' },
        { name: 'note', type: 'text', maxLength: 300 },
      ],
    },
    { name: 'createdBy', type: 'relationship', relationTo: 'users' },
  ],
  timestamps: true,
}
