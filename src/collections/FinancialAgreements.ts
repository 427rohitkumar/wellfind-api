import type { CollectionConfig } from 'payload'
import { canRead, canWrite } from '@/lib/permissions'

export const collectionModes = ['platform', 'direct_to_teacher', 'hybrid'] as const
export type CollectionMode = (typeof collectionModes)[number]

/**
 * Versioned commercial agreements per teacher allocation.
 * Preserves historical tuition fee, teacher payout, and commission splits when terms are renegotiated.
 */
export const FinancialAgreements: CollectionConfig = {
  slug: 'financial-agreements',
  admin: {
    useAsTitle: 'effectiveFrom',
    defaultColumns: ['allocation', 'parentMonthlyFeePaise', 'teacherMonthlyPayoutPaise', 'commissionPercent', 'isActive'],
  },
  access: {
    read: ({ req: { user } }) => canRead(user, 'business_finance'),
    create: ({ req: { user } }) => canWrite(user, 'business_finance'),
    update: ({ req: { user } }) => canWrite(user, 'business_finance'),
    delete: () => false,
  },
  fields: [
    { name: 'allocation', type: 'relationship', relationTo: 'teacher-allocations', required: true, index: true },
    { name: 'student', type: 'relationship', relationTo: 'students', index: true },
    { name: 'teacher', type: 'relationship', relationTo: 'teacher-profiles', index: true },
    { name: 'parentMonthlyFeePaise', type: 'number', required: true, min: 0 },
    { name: 'teacherMonthlyPayoutPaise', type: 'number', required: true, min: 0 },
    { name: 'wellfindCommissionPaise', type: 'number', required: true },
    { name: 'commissionPercent', type: 'number', required: true },
    {
      name: 'collectionMode',
      type: 'select',
      options: [...collectionModes],
      defaultValue: 'hybrid',
      required: true,
    },
    { name: 'effectiveFrom', type: 'date', required: true, index: true },
    { name: 'effectiveTo', type: 'date' },
    { name: 'isActive', type: 'checkbox', defaultValue: true, index: true },
    { name: 'overrideApproved', type: 'checkbox', defaultValue: false },
    { name: 'overrideReason', type: 'textarea', maxLength: 1000 },
    { name: 'overrideBy', type: 'relationship', relationTo: 'users' },
    { name: 'createdBy', type: 'relationship', relationTo: 'users' },
    { name: 'notes', type: 'textarea', maxLength: 1000 },
  ],
  timestamps: true,
}
