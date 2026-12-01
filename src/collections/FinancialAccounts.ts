import type { CollectionConfig } from 'payload'
import { canRead, canWrite } from '@/lib/permissions'

export const FinancialAccounts: CollectionConfig = {
  slug: 'financial-accounts',
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['code', 'name', 'accountType', 'subType', 'isActive'],
  },
  access: {
    read: ({ req: { user } }) => canRead(user, 'business_finance'),
    create: ({ req: { user } }) => canWrite(user, 'business_finance'),
    update: ({ req: { user } }) => canWrite(user, 'business_finance'),
    delete: ({ req: { user } }) => canWrite(user, 'business_finance'),
  },
  fields: [
    { name: 'code', type: 'text', required: true, unique: true, index: true, maxLength: 40 },
    { name: 'name', type: 'text', required: true, maxLength: 120 },
    {
      name: 'accountType',
      type: 'select',
      options: ['asset', 'liability', 'revenue', 'expense'],
      required: true,
      index: true,
    },
    {
      name: 'subType',
      type: 'select',
      options: ['cash', 'bank', 'clearing', 'receivable', 'payable', 'revenue', 'expense'],
      required: true,
    },
    { name: 'openingBalancePaise', type: 'number', defaultValue: 0 },
    { name: 'isSystem', type: 'checkbox', defaultValue: false },
    { name: 'isActive', type: 'checkbox', defaultValue: true },
    { name: 'notes', type: 'textarea', maxLength: 1000 },
  ],
  timestamps: true,
}
