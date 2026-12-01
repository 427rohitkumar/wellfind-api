import type { CollectionConfig } from 'payload'
import { canRead } from '@/lib/permissions'
import { collectionModes } from './FinancialAgreements'

export const transactionTypes = [
  'tuition_collection',
  'teacher_commission',
  'physical_assessment_collection',
  'online_assessment_collection',
  'teacher_registration_fee',
  'course_revenue',
  'advertising_revenue',
  'other_income',
  'teacher_payout',
  'tester_payout',
  'marketing_expense',
  'server_expense',
  'application_expense',
  'operational_expense',
  'other_expense',
  'refund',
  'reversal',
  'payment_failure',
  'receivable',
  'payable',
  'adjustment',
] as const
export type TransactionType = (typeof transactionTypes)[number]

export const financialCategories = [
  'revenue',
  'direct_cost',
  'operating_expense',
  'asset_movement',
  'liability_movement',
  'adjustment',
] as const

export const ledgerSourceModules = [
  'allocations',
  'payouts',
  'assessments',
  'registration',
  'expenses',
  'manual',
  'courses',
  'advertising',
] as const

export const ledgerPaymentStatuses = ['pending', 'settled', 'failed', 'refunded', 'reversed', 'cancelled'] as const

/**
 * Immutable central financial transaction ledger.
 * Every financial movement is stored in integer paise with a unique idempotencyKey.
 * Corrections must post compensating reversal/adjustment entries; updates and deletes are blocked.
 */
export const FinancialTransactions: CollectionConfig = {
  slug: 'financial-transactions',
  admin: {
    useAsTitle: 'transactionCode',
    defaultColumns: ['transactionCode', 'transactionDate', 'transactionType', 'grossAmountPaise', 'paymentStatus'],
  },
  access: {
    read: ({ req: { user } }) => canRead(user, 'business_finance'),
    create: () => false,
    update: () => false,
    delete: () => false,
  },
  fields: [
    { name: 'transactionCode', type: 'text', required: true, unique: true, index: true, maxLength: 80 },
    { name: 'idempotencyKey', type: 'text', required: true, unique: true, index: true, maxLength: 160 },
    { name: 'transactionDate', type: 'date', required: true, index: true },
    {
      name: 'transactionType',
      type: 'select',
      options: [...transactionTypes],
      required: true,
      index: true,
    },
    {
      name: 'financialCategory',
      type: 'select',
      options: [...financialCategories],
      required: true,
      index: true,
    },
    {
      name: 'sourceModule',
      type: 'select',
      options: [...ledgerSourceModules],
      required: true,
      index: true,
    },
    {
      name: 'collectionMode',
      type: 'select',
      options: [...collectionModes],
      defaultValue: 'platform',
      required: true,
    },
    { name: 'debitAccount', type: 'relationship', relationTo: 'financial-accounts' },
    { name: 'creditAccount', type: 'relationship', relationTo: 'financial-accounts' },
    { name: 'grossAmountPaise', type: 'number', required: true },
    { name: 'directCostPaise', type: 'number', defaultValue: 0 },
    { name: 'netAmountPaise', type: 'number', required: true },
    { name: 'currency', type: 'text', defaultValue: 'INR', maxLength: 10 },
    { name: 'paymentMethod', type: 'text', maxLength: 60 },
    {
      name: 'paymentStatus',
      type: 'select',
      options: [...ledgerPaymentStatuses],
      defaultValue: 'settled',
      required: true,
      index: true,
    },
    { name: 'isTestMode', type: 'checkbox', defaultValue: false, index: true },
    { name: 'referenceId', type: 'text', maxLength: 160, index: true },
    { name: 'description', type: 'textarea', maxLength: 1000 },
    { name: 'student', type: 'relationship', relationTo: 'students', index: true },
    { name: 'teacher', type: 'relationship', relationTo: 'teacher-profiles', index: true },
    { name: 'allocation', type: 'relationship', relationTo: 'teacher-allocations', index: true },
    { name: 'enquiryTest', type: 'relationship', relationTo: 'enquiry-tests', index: true },
    { name: 'studentTestPayment', type: 'relationship', relationTo: 'student-test-payments', index: true },
    { name: 'payment', type: 'relationship', relationTo: 'payments', index: true },
    { name: 'teacherPayout', type: 'relationship', relationTo: 'teacher-payouts', index: true },
    { name: 'expense', type: 'relationship', relationTo: 'business-expenses', index: true },
    { name: 'commissionRecord', type: 'relationship', relationTo: 'monthly-commission-records', index: true },
    { name: 'reversalOf', type: 'relationship', relationTo: 'financial-transactions', index: true },
    { name: 'rateSnapshot', type: 'json' },
    { name: 'createdBy', type: 'relationship', relationTo: 'users' },
  ],
  timestamps: true,
}
