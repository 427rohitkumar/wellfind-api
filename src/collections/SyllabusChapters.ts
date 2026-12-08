import type { CollectionConfig } from 'payload'
import { canRead, canWrite } from '@/lib/permissions'

/** The chapter list per board, class and subject, kept by the Assessment Manager. Academic papers point at these. */
export const SyllabusChapters: CollectionConfig = {
  slug: 'syllabus-chapters',
  admin: { useAsTitle: 'name', defaultColumns: ['board', 'studentClass', 'subject', 'name'] },
  access: {
    read: ({ req: { user } }) => canRead(user, 'question_papers') || canRead(user, 'tests'),
    create: ({ req: { user } }) => canWrite(user, 'question_papers'),
    update: ({ req: { user } }) => canWrite(user, 'question_papers'),
    delete: ({ req: { user } }) => canWrite(user, 'question_papers'),
  },
  fields: [
    { name: 'board', type: 'text', required: true, index: true, maxLength: 40 },
    { name: 'studentClass', type: 'text', required: true, index: true, maxLength: 40 },
    { name: 'subject', type: 'text', required: true, maxLength: 60 },
    { name: 'name', type: 'text', required: true, maxLength: 120 },
    { name: 'position', type: 'number', min: 1, admin: { description: 'Order of the chapter in its book (study material). Empty = by creation.' } },
  ],
}
