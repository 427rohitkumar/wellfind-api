import type { CollectionConfig } from 'payload'
import { canRead, canWrite } from '@/lib/permissions'

export const TuitionFeePayments: CollectionConfig = {
  slug: 'tuition-fee-payments',
  admin: {
    useAsTitle: 'receiptNumber',
    defaultColumns: ['demoRequest', 'monthKey', 'amountPaid', 'paymentMethod', 'status', 'receiptNumber'],
  },
  access: {
    create: ({ req: { user } }) => Boolean(user),
    read: ({ req: { user } }) => canRead(user, 'allocation'),
    update: ({ req: { user } }) => canWrite(user, 'allocation'),
    delete: ({ req: { user } }) => canWrite(user, 'allocation'),
  },
  fields: [
    { name: 'demoRequest', type: 'relationship', relationTo: 'demo-requests', required: true, index: true },
    { name: 'teacherUser', type: 'relationship', relationTo: 'users', required: true, index: true },
    { name: 'parentUser', type: 'relationship', relationTo: 'users', required: true, index: true },
    { name: 'monthKey', type: 'text', required: true, index: true, maxLength: 10 },
    { name: 'confirmedClasses', type: 'number', defaultValue: 0 },
    { name: 'expectedClasses', type: 'number', defaultValue: 0 },
    { name: 'agreedMonthlyFee', type: 'number', defaultValue: 0 },
    { name: 'amountDue', type: 'number', defaultValue: 0 },
    { name: 'amountPaid', type: 'number', required: true, min: 0 },
    {
      name: 'paymentMethod',
      type: 'select',
      options: ['cash', 'upi', 'bank', 'online'],
      defaultValue: 'upi',
      required: true,
    },
    {
      name: 'status',
      type: 'select',
      options: ['pending', 'partial', 'paid'],
      defaultValue: 'paid',
      required: true,
    },
    { name: 'receiptNumber', type: 'text', unique: true, index: true, maxLength: 60 },
    { name: 'referenceNote', type: 'text', maxLength: 300 },
    { name: 'paidAt', type: 'date' },
    {
      name: 'markedByRole',
      type: 'select',
      options: ['teacher', 'parent'],
      required: true,
    },
    { name: 'parentConfirmed', type: 'checkbox', defaultValue: false },
    { name: 'parentConfirmedAt', type: 'date' },
    { name: 'teacherConfirmed', type: 'checkbox', defaultValue: false },
    { name: 'teacherConfirmedAt', type: 'date' },
  ],
  timestamps: true,
}
