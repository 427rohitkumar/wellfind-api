import type { CollectionConfig } from 'payload'
import { canRead } from '@/lib/permissions'

/**
 * Append-only financial audit trail.
 * Writes occur exclusively via server-side services with overrideAccess: true.
 */
export const FinancialAuditLogs: CollectionConfig = {
  slug: 'financial-audit-logs',
  admin: {
    useAsTitle: 'action',
    defaultColumns: ['action', 'entityType', 'entityId', 'actor', 'occurredAt'],
  },
  access: {
    create: () => false,
    read: ({ req: { user } }) => canRead(user, 'business_finance'),
    update: () => false,
    delete: () => false,
  },
  fields: [
    { name: 'action', type: 'text', required: true, maxLength: 120, index: true },
    { name: 'entityType', type: 'text', required: true, maxLength: 80, index: true },
    { name: 'entityId', type: 'text', maxLength: 80, index: true },
    { name: 'actor', type: 'relationship', relationTo: 'users', index: true },
    { name: 'reason', type: 'textarea', maxLength: 2000 },
    { name: 'before', type: 'json' },
    { name: 'after', type: 'json' },
    { name: 'occurredAt', type: 'date', required: true, index: true },
  ],
  timestamps: true,
}
