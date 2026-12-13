import type { CollectionConfig } from 'payload'
import { canRead, canWrite } from '@/lib/permissions'

/** Skill-based online courses managed by Admin / Course Manager. Content lives separately in StudyCourses. */
export const SkillCourses: CollectionConfig = {
  slug: 'skill-courses',
  admin: { useAsTitle: 'title', defaultColumns: ['title', 'category', 'salePrice', 'status'] },
  access: {
    read: ({ req: { user } }) => Boolean(user),
    create: ({ req: { user } }) => canWrite(user, 'courses'),
    update: ({ req: { user } }) => canWrite(user, 'courses'),
    delete: ({ req: { user } }) => canWrite(user, 'courses'),
  },
  fields: [
    { name: 'title', type: 'text', required: true, maxLength: 160 },
    { name: 'subtitle', type: 'textarea', maxLength: 400 },
    { name: 'slug', type: 'text', required: true, unique: true, index: true, maxLength: 180 },
    {
      name: 'mainCategory',
      type: 'select',
      defaultValue: 'IT',
      options: [
        { label: 'IT', value: 'IT' },
        { label: 'Non-IT', value: 'Non-IT' },
      ],
      index: true,
    },
    { name: 'category', type: 'text', required: true, index: true, maxLength: 80 },
    { name: 'domain', type: 'text', maxLength: 100 },
    { name: 'skillLevel', type: 'text', defaultValue: 'Beginner', maxLength: 60 },
    { name: 'instructorName', type: 'text', maxLength: 120 },
    { name: 'instructorBio', type: 'textarea', maxLength: 600 },
    { name: 'thumbnail', type: 'text', maxLength: 600 },
    { name: 'introVideoUrl', type: 'text', maxLength: 600 },
    { name: 'introVideoSource', type: 'text', maxLength: 30 },
    { name: 'introVideoDuration', type: 'text', maxLength: 40 },
    { name: 'toolsCovered', type: 'json' },
    { name: 'hardwareReq', type: 'text', maxLength: 400 },
    { name: 'certificateIncluded', type: 'checkbox', defaultValue: true },
    /** 0 = no quiz requirement; otherwise the share of correct MCQ answers needed for a certificate. */
    { name: 'certificateMinQuizScore', type: 'number', defaultValue: 0, min: 0, max: 100 },
    { name: 'highlights', type: 'json' },
    /** Links to StudyCourses.courseName created by Content Manager */
    { name: 'studyCourseName', type: 'text', index: true, maxLength: 120 },
    { name: 'planName', type: 'text', defaultValue: 'Standard Plan', maxLength: 80 },
    { name: 'durationLabel', type: 'text', defaultValue: '6 Months Access', maxLength: 80 },
    /** 0 or null means Lifetime Access */
    { name: 'validityDays', type: 'number', defaultValue: 180, min: 0 },
    { name: 'regularPrice', type: 'number', defaultValue: 0, min: 0 },
    { name: 'salePrice', type: 'number', required: true, defaultValue: 0, min: 0 },
    { name: 'razorpayEnabled', type: 'checkbox', defaultValue: true },
    {
      name: 'status',
      type: 'select',
      defaultValue: 'published',
      options: [
        { label: 'Published', value: 'published' },
        { label: 'Draft', value: 'draft' },
      ],
      index: true,
    },
  ],
}
