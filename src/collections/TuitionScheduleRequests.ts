import type { CollectionConfig } from 'payload'
import { canRead, canWrite } from '@/lib/permissions'

export const TuitionScheduleRequests: CollectionConfig = {
  slug: 'tuition-schedule-requests',
  admin: {
    useAsTitle: 'requestType',
    defaultColumns: ['demoRequest', 'requestType', 'requestedDate', 'status', 'requestedByRole'],
  },
  access: {
    create: ({ req: { user } }) => Boolean(user),
    read: ({ req: { user } }) => canRead(user, 'allocation'),
    update: ({ req: { user } }) => canWrite(user, 'allocation'),
    delete: ({ req: { user } }) => canWrite(user, 'allocation'),
  },
  fields: [
    { name: 'demoRequest', type: 'relationship', relationTo: 'demo-requests', required: true, index: true },
    { name: 'requestedBy', type: 'relationship', relationTo: 'users', required: true, index: true },
    {
      name: 'requestedByRole',
      type: 'select',
      options: ['teacher', 'parent'],
      required: true,
    },
    {
      name: 'requestType',
      type: 'select',
      options: ['leave', 'reschedule', 'extra_class'],
      required: true,
    },
    { name: 'originalDate', type: 'text', maxLength: 16 },
    { name: 'requestedDate', type: 'text', required: true, maxLength: 16 },
    { name: 'requestedSlot', type: 'text', maxLength: 80 },
    { name: 'reason', type: 'textarea', required: true, maxLength: 1000 },
    {
      name: 'status',
      type: 'select',
      options: ['pending', 'approved', 'rejected'],
      defaultValue: 'pending',
      required: true,
      index: true,
    },
    { name: 'responseNote', type: 'text', maxLength: 500 },
    { name: 'respondedAt', type: 'date' },
  ],
  timestamps: true,
}
