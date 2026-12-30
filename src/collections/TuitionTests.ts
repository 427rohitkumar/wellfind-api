import type { CollectionConfig } from 'payload'
import { canRead, canWrite } from '@/lib/permissions'

export const TuitionTests: CollectionConfig = {
  slug: 'tuition-tests',
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['demoRequest', 'subject', 'title', 'marksObtained', 'maxMarks', 'percentage', 'grade', 'isWeakTopic'],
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
    { name: 'title', type: 'text', required: true, maxLength: 160 },
    { name: 'subject', type: 'text', required: true, maxLength: 80 },
    { name: 'chapterTitle', type: 'text', maxLength: 200 },
    {
      name: 'testType',
      type: 'select',
      options: ['weekly', 'monthly', 'chapter', 'mock'],
      defaultValue: 'weekly',
      required: true,
    },
    { name: 'testDate', type: 'text', required: true, maxLength: 16 },
    { name: 'marksObtained', type: 'number', required: true, min: 0 },
    { name: 'maxMarks', type: 'number', required: true, min: 1 },
    { name: 'percentage', type: 'number', required: true, min: 0, max: 100 },
    { name: 'grade', type: 'text', required: true, maxLength: 4 },
    { name: 'isWeakTopic', type: 'checkbox', defaultValue: false, index: true },
    { name: 'teacherRemarks', type: 'textarea', maxLength: 1000 },
  ],
  timestamps: true,
}
