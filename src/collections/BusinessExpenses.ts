import type { CollectionConfig } from 'payload'
import { canRead, canWrite } from '@/lib/permissions'

export const expensePaymentMethods = ['upi', 'bank_transfer', 'card', 'cash', 'razorpay', 'other'] as const
export const expenseRecurrenceFrequencies = ['one_time', 'monthly', 'quarterly', 'annual'] as const
export const expensePaymentStatuses = ['pending', 'approved', 'paid', 'overdue', 'cancelled'] as const

export const BusinessExpenses: CollectionConfig = {
  slug: 'business-expenses',
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'category', 'subcategory', 'amountPaise', 'paymentStatus', 'dueDate'],
  },
  access: {
    read: ({ req: { user } }) => canRead(user, 'business_finance'),
    create: ({ req: { user } }) => canWrite(user, 'business_finance'),
    update: ({ req: { user } }) => canWrite(user, 'business_finance'),
    delete: ({ req: { user } }) => canWrite(user, 'business_finance'),
  },
  fields: [
    { name: 'title', type: 'text', required: true, maxLength: 200 },
    { name: 'category', type: 'text', required: true, maxLength: 100, index: true },
    { name: 'subcategory', type: 'text', required: true, maxLength: 120, index: true },
    { name: 'description', type: 'textarea', maxLength: 2000 },
    { name: 'amountPaise', type: 'number', required: true, min: 0 },
    { name: 'paymentDate', type: 'date', index: true },
    { name: 'dueDate', type: 'date', index: true },
    {
      name: 'paymentMethod',
      type: 'select',
      options: [...expensePaymentMethods],
      defaultValue: 'bank_transfer',
      required: true,
    },
    { name: 'vendor', type: 'text', maxLength: 200 },
    { name: 'invoiceNumber', type: 'text', maxLength: 120 },
    { name: 'receiptFile', type: 'relationship', relationTo: 'user-files' },
    { name: 'receiptUrl', type: 'text', maxLength: 500 },
    { name: 'isRecurring', type: 'checkbox', defaultValue: false, index: true },
    {
      name: 'recurrenceFrequency',
      type: 'select',
      options: [...expenseRecurrenceFrequencies],
      defaultValue: 'one_time',
      required: true,
    },
    { name: 'nextDueDate', type: 'date', index: true },
    { name: 'parentSchedule', type: 'relationship', relationTo: 'business-expenses', index: true },
    { name: 'occurrenceKey', type: 'text', unique: true, index: true, maxLength: 120 },
    {
      name: 'paymentStatus',
      type: 'select',
      options: [...expensePaymentStatuses],
      defaultValue: 'pending',
      required: true,
      index: true,
    },
    { name: 'createdBy', type: 'relationship', relationTo: 'users' },
    { name: 'approvedBy', type: 'relationship', relationTo: 'users' },
    { name: 'approvedAt', type: 'date' },
  ],
  timestamps: true,
}
