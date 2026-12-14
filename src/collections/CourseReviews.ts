import type { CollectionConfig } from 'payload'
import { canRead, canWrite } from '@/lib/permissions'

/** Verified student ratings & reviews for SkillCourses (1 per paid & completed enrollment). */
export const CourseReviews: CollectionConfig = {
  slug: 'course-reviews',
  admin: {
    useAsTitle: 'studentName',
    defaultColumns: ['course', 'studentName', 'rating', 'status', 'createdAt'],
  },
  access: {
    read: ({ req: { user } }) => Boolean(user) && canRead(user, 'courses'),
    create: ({ req: { user } }) => canWrite(user, 'courses'),
    update: ({ req: { user } }) => canWrite(user, 'courses'),
    delete: ({ req: { user } }) => canWrite(user, 'courses'),
  },
  fields: [
    { name: 'course', type: 'relationship', relationTo: 'skill-courses' as any, required: true, index: true },
    { name: 'enrollment', type: 'relationship', relationTo: 'course-enrollments' as any, required: true, unique: true, index: true },
    { name: 'studentName', type: 'text', required: true, maxLength: 120 },
    { name: 'rating', type: 'number', required: true, min: 1, max: 5 },
    { name: 'comment', type: 'textarea', required: true, maxLength: 1000 },
    {
      name: 'verifiedVia',
      type: 'select',
      defaultValue: 'course_page',
      options: [
        { label: 'Course Page Verification', value: 'course_page' },
        { label: 'Admin Review Link', value: 'review_link' },
      ],
    },
    {
      name: 'status',
      type: 'select',
      defaultValue: 'published',
      options: [
        { label: 'Published', value: 'published' },
        { label: 'Hidden', value: 'hidden' },
      ],
      index: true,
    },
  ],
}
