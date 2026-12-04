import type { CollectionConfig } from 'payload'
import { canRead, canWrite } from '@/lib/permissions'

export const STUDY_BOARDS = ['CBSE', 'ICSE', 'Bihar Board', 'Wellfind Kids'] as const

export const STUDY_CLASSES = [
  'Nursery',
  'LKG',
  'UKG',
  'Class 1',
  'Class 2',
  'Class 3',
  'Class 4',
  'Class 5',
  'Class 6',
  'Class 7',
  'Class 8',
  'Class 9',
  'Class 10',
] as const

export const STUDY_CONTENT_TYPES = [
  'Chapter Notes',
  'Worksheet',
  'Formula Sheet',
  'Revision Guide',
  'Activity Pack',
] as const

export const STUDY_STATUSES = ['draft', 'pending_review', 'published', 'rejected'] as const

export const StudyMaterials: CollectionConfig = {
  slug: 'study-materials',
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'board', 'studentClass', 'subject', 'chapterTitle', 'status', 'updatedAt'],
  },
  access: {
    read: ({ req: { user } }) => Boolean(user) && canRead(user, 'study_materials'),
    create: ({ req: { user } }) => canWrite(user, 'study_materials'),
    update: ({ req: { user } }) => canWrite(user, 'study_materials'),
    delete: ({ req: { user } }) => canWrite(user, 'study_materials'),
  },
  fields: [
    { name: 'title', type: 'text', required: true, maxLength: 240 },
    {
      name: 'board',
      type: 'select',
      required: true,
      options: [...STUDY_BOARDS],
      index: true,
    },
    {
      name: 'studentClass',
      type: 'select',
      required: true,
      options: [...STUDY_CLASSES],
      index: true,
    },
    { name: 'subject', type: 'text', required: true, maxLength: 100, index: true },
    { name: 'chapterNumber', type: 'number', min: 1 },
    { name: 'chapterTitle', type: 'text', required: true, maxLength: 200 },
    {
      name: 'contentType',
      type: 'select',
      required: true,
      defaultValue: 'Chapter Notes',
      options: [...STUDY_CONTENT_TYPES],
    },
    { name: 'summary', type: 'textarea', maxLength: 2000 },
    { name: 'body', type: 'textarea', maxLength: 30000 },
    { name: 'attachmentUrl', type: 'text', maxLength: 1000 },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'draft',
      options: [...STUDY_STATUSES],
      index: true,
    },
    {
      name: 'slotKey',
      type: 'text',
      index: true,
      admin: {
        description: 'Canonical key (board::class::subject::chapter::type) to prevent duplicate published master content.',
      },
    },
    { name: 'createdBy', type: 'relationship', relationTo: 'users', index: true },
    { name: 'createdByName', type: 'text', maxLength: 120 },
    { name: 'createdByRole', type: 'text', maxLength: 60 },
    { name: 'reviewedBy', type: 'relationship', relationTo: 'users' },
    { name: 'reviewedByName', type: 'text', maxLength: 120 },
    { name: 'reviewedAt', type: 'date' },
    { name: 'rejectionReason', type: 'textarea', maxLength: 1000 },
  ],
}
