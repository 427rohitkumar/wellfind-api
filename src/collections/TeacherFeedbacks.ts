import type { CollectionConfig } from 'payload'
import { canRead, canWrite } from '@/lib/permissions'

export const TeacherFeedbacks: CollectionConfig = {
  slug: 'teacher-feedbacks',
  admin: {
    useAsTitle: 'id',
    defaultColumns: ['teacher', 'student', 'rating', 'satisfied', 'submittedVia', 'submittedAt'],
  },
  access: {
    read: ({ req: { user } }) => canRead(user, 'teachers') || canRead(user, 'allocation'),
    create: ({ req: { user } }) => canWrite(user, 'teachers'),
    update: ({ req: { user } }) => canWrite(user, 'teachers'),
    delete: ({ req: { user } }) => canWrite(user, 'teachers'),
  },
  fields: [
    { name: 'allocation', type: 'relationship', relationTo: 'teacher-allocations', required: true, index: true },
    { name: 'student', type: 'relationship', relationTo: 'students', required: true, index: true },
    { name: 'teacher', type: 'relationship', relationTo: 'teacher-profiles', required: true, index: true },
    { name: 'rating', type: 'number', min: 1, max: 5, required: true },
    { name: 'satisfied', type: 'checkbox', defaultValue: true },
    { name: 'message', type: 'textarea', maxLength: 2000, required: true },
    { name: 'submittedVia', type: 'text', maxLength: 20, defaultValue: 'link' },
    { name: 'submittedAt', type: 'date', required: true },
  ],
  timestamps: true,
}
