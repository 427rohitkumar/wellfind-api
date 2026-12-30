import type { CollectionConfig } from 'payload'
import { canRead, canWrite } from '@/lib/permissions'

export const TuitionSyllabusItems: CollectionConfig = {
  slug: 'tuition-syllabus-items',
  admin: {
    useAsTitle: 'chapterTitle',
    defaultColumns: ['demoRequest', 'subject', 'chapterTitle', 'status', 'progressPercent'],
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
    { name: 'board', type: 'text', maxLength: 40 },
    { name: 'studentClass', type: 'text', maxLength: 40 },
    { name: 'subject', type: 'text', required: true, maxLength: 80 },
    { name: 'chapterTitle', type: 'text', required: true, maxLength: 200 },
    {
      name: 'status',
      type: 'select',
      options: ['not_started', 'in_progress', 'completed'],
      defaultValue: 'not_started',
      required: true,
      index: true,
    },
    { name: 'progressPercent', type: 'number', min: 0, max: 100, defaultValue: 0 },
    { name: 'position', type: 'number', defaultValue: 1 },
    { name: 'teacherChecked', type: 'checkbox', defaultValue: false },
    { name: 'teacherCheckedAt', type: 'date' },
    { name: 'studentChecked', type: 'checkbox', defaultValue: false },
    { name: 'studentCheckedAt', type: 'date' },
    { name: 'completedAt', type: 'date' },
    { name: 'notes', type: 'text', maxLength: 500 },
  ],
  timestamps: true,
}
