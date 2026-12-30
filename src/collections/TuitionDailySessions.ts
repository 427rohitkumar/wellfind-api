import type { CollectionConfig } from 'payload'
import { canRead, canWrite } from '@/lib/permissions'

export const TuitionDailySessions: CollectionConfig = {
  slug: 'tuition-daily-sessions',
  admin: {
    useAsTitle: 'sessionDate',
    defaultColumns: ['demoRequest', 'sessionDate', 'status', 'focusLevel', 'checkInAt', 'checkOutAt'],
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
    { name: 'sessionDate', type: 'text', required: true, index: true, maxLength: 16 },
    {
      name: 'status',
      type: 'select',
      options: ['scheduled', 'in_progress', 'completed', 'cancelled', 'late'],
      defaultValue: 'in_progress',
      required: true,
      index: true,
    },
    { name: 'checkInAt', type: 'date' },
    { name: 'checkInLat', type: 'number' },
    { name: 'checkInLng', type: 'number' },
    { name: 'distanceMeters', type: 'number' },
    { name: 'proximityVerified', type: 'checkbox', defaultValue: false },
    { name: 'checkOutAt', type: 'date' },
    { name: 'durationMinutes', type: 'number' },
    { name: 'isLate', type: 'checkbox', defaultValue: false },
    { name: 'lateMinutes', type: 'number', defaultValue: 0 },
    { name: 'topicCovered', type: 'text', maxLength: 300 },
    { name: 'homeworkAssigned', type: 'textarea', maxLength: 1500 },
    {
      name: 'focusLevel',
      type: 'select',
      options: ['high', 'medium', 'needs_attention'],
    },
    { name: 'teacherRemarks', type: 'textarea', maxLength: 1000 },
    { name: 'homeworkDone', type: 'checkbox', defaultValue: false },
    { name: 'homeworkDoneAt', type: 'date' },
    { name: 'voiceSummaryUrl', type: 'text', maxLength: 600 },
    { name: 'attachments', type: 'json' },
  ],
  timestamps: true,
}
