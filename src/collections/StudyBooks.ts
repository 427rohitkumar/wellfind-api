import type { CollectionConfig } from 'payload'
import { canRead, canWrite } from '@/lib/permissions'

/** Extra facts about one book (board + class + subject). A book itself is made of chapters and topics; this holds its picture. */
export const StudyBooks: CollectionConfig = {
  slug: 'study-books',
  admin: { useAsTitle: 'subject', defaultColumns: ['board', 'studentClass', 'subject'] },
  access: {
    read: ({ req: { user } }) => canRead(user, 'study_materials'),
    create: ({ req: { user } }) => canWrite(user, 'study_materials'),
    update: ({ req: { user } }) => canWrite(user, 'study_materials'),
    delete: ({ req: { user } }) => canWrite(user, 'study_materials'),
  },
  fields: [
    { name: 'board', type: 'text', required: true, index: true, maxLength: 40 },
    { name: 'studentClass', type: 'text', required: true, index: true, maxLength: 40 },
    { name: 'subject', type: 'text', required: true, maxLength: 60 },
    { name: 'thumbnail', type: 'text', maxLength: 600, admin: { description: 'Cover picture of the book (https link). Empty = the default cover.' } },
    { name: 'description', type: 'textarea', maxLength: 400, admin: { description: 'Short text about the book, shown on the book card and page.' } },
  ],
}
