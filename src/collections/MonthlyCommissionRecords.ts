import type { CollectionConfig } from 'payload'
import { canRead, canWrite } from '@/lib/permissions'
import { collectionModes } from './FinancialAgreements'

export const tuitionCollectionStatuses = ['pending', 'partial', 'collected', 'direct_to_teacher', 'waived', 'cancelled'] as const
export const commissionStatuses = ['accrued', 'collected', 'receivable', 'waived', 'reversed'] as const
export const monthlyPayoutStatuses = ['pending', 'approved', 'processing', 'paid', 'failed', 'cancelled'] as const

/**
 * Individual monthly commission & payout obligation record per (allocation, YYYY-MM).
 * Idempotency key `MCR:<allocationId>:<YYYY-MM>` prevents duplicate monthly obligations.
 */
export const MonthlyCommissionRecords: CollectionConfig = {
  slug: 'monthly-commission-records',
  admin: {
    useAsTitle: 'periodMonth',
    defaultColumns: ['periodMonth', 'allocation', 'parentFeePaise', 'commissionPaise', 'teacherPayablePaise', 'payoutStatus'],
  },
  access: {
    read: ({ req: { user } }) => canRead(user, 'business_finance'),
    create: ({ req: { user } }) => canWrite(user, 'business_finance'),
    update: ({ req: { user } }) => canWrite(user, 'business_finance'),
    delete: () => false,
  },
  fields: [
    { name: 'idempotencyKey', type: 'text', required: true, unique: true, index: true, maxLength: 120 },
    { name: 'allocation', type: 'relationship', relationTo: 'teacher-allocations', required: true, index: true },
    { name: 'agreement', type: 'relationship', relationTo: 'financial-agreements', index: true },
    { name: 'student', type: 'relationship', relationTo: 'students', index: true },
    { name: 'teacher', type: 'relationship', relationTo: 'teacher-profiles', index: true },
    { name: 'periodMonth', type: 'text', required: true, index: true, maxLength: 7 },
    { name: 'activeDays', type: 'number', required: true, min: 0 },
    { name: 'totalDaysInMonth', type: 'number', required: true, min: 1 },
    { name: 'prorationFactor', type: 'number', required: true, defaultValue: 1 },
    { name: 'parentFeePaise', type: 'number', required: true, min: 0 },
    { name: 'teacherPayablePaise', type: 'number', required: true, min: 0 },
    { name: 'commissionPaise', type: 'number', required: true },
    { name: 'commissionPercent', type: 'number', required: true },
    {
      name: 'collectionMode',
      type: 'select',
      options: [...collectionModes],
      defaultValue: 'hybrid',
      required: true,
    },
    {
      name: 'tuitionCollectionStatus',
      type: 'select',
      options: [...tuitionCollectionStatuses],
      defaultValue: 'pending',
      required: true,
      index: true,
    },
    { name: 'collectedAmountPaise', type: 'number', defaultValue: 0, min: 0 },
    {
      name: 'commissionStatus',
      type: 'select',
      options: [...commissionStatuses],
      defaultValue: 'accrued',
      required: true,
      index: true,
    },
    {
      name: 'payoutStatus',
      type: 'select',
      options: [...monthlyPayoutStatuses],
      defaultValue: 'pending',
      required: true,
      index: true,
    },
    { name: 'paidAmountPaise', type: 'number', defaultValue: 0, min: 0 },
    { name: 'payoutReference', type: 'text', maxLength: 160 },
    { name: 'notes', type: 'textarea', maxLength: 1000 },
  ],
  timestamps: true,
}
