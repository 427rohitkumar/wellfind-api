import type { CollectionConfig } from 'payload'
import { canRead, canWrite } from '@/lib/permissions'

/** An online course collection (for example "C Language"): its description and picture. The lessons are study material of the course track. */
export const StudyCourses: CollectionConfig = {
  slug: 'study-courses',
  admin: { useAsTitle: 'courseName', defaultColumns: ['courseCategory', 'courseName'] },
  access: {
    read: ({ req: { user } }) => canRead(user, 'study_materials'),
    create: ({ req: { user } }) => canWrite(user, 'study_materials'),
    update: ({ req: { user } }) => canWrite(user, 'study_materials'),
    delete: ({ req: { user } }) => canWrite(user, 'study_materials'),
  },
  fields: [
    { name: 'courseCategory', type: 'text', required: true, index: true, maxLength: 80 },
    { name: 'courseName', type: 'text', required: true, maxLength: 120 },
    { name: 'thumbnail', type: 'text', maxLength: 600 },
    { name: 'description', type: 'textarea', maxLength: 400 },
  ],
}
