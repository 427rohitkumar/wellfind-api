import type { CollectionConfig } from 'payload'
import { canRead, canWrite } from '@/lib/permissions'

export const FinancialScenarios: CollectionConfig = {
  slug: 'financial-scenarios',
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'forecastMonths', 'createdBy', 'createdAt'],
  },
  access: {
    read: ({ req: { user } }) => canRead(user, 'business_finance'),
    create: ({ req: { user } }) => canWrite(user, 'business_finance'),
    update: ({ req: { user } }) => canWrite(user, 'business_finance'),
    delete: ({ req: { user } }) => canWrite(user, 'business_finance'),
  },
  fields: [
    { name: 'name', type: 'text', required: true, maxLength: 120 },
    { name: 'description', type: 'textarea', maxLength: 500 },
    { name: 'forecastMonths', type: 'number', required: true, defaultValue: 1, min: 1, max: 60 },
    { name: 'assumptions', type: 'json', required: true },
    { name: 'projections', type: 'json', required: true },
    { name: 'createdBy', type: 'relationship', relationTo: 'users' },
  ],
  timestamps: true,
}
