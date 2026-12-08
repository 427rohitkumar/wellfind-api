import type { CollectionConfig } from 'payload'
import { isSuperAdminRole } from '@/lib/auth'

export const STUDY_TRACKS = ['school', 'course'] as const
export type StudyTrack = (typeof STUDY_TRACKS)[number]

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

/** Classes shown on the website now. Nursery, LKG and UKG material is added later. */
export const PUBLIC_STUDY_CLASSES: readonly string[] = STUDY_CLASSES.slice(3)

export const STUDY_CONTENT_TYPES = [
  'Chapter Notes',
  'Worksheet',
  'Formula Sheet',
  'Revision Guide',
  'Activity Pack',
  'Video Lesson',
] as const

export const STUDY_ACCESS_LEVELS = ['public', 'private'] as const

export const STUDY_STATUSES = ['draft', 'pending_review', 'published', 'rejected'] as const
export type StudyStatus = (typeof STUDY_STATUSES)[number]

/**
 * Study notes: school material by board, class, subject and chapter, or online course lessons.
 * The CRM and website use the custom routes (`/api/study-materials`, `/api/public/study-materials`),
 * which apply class allocation and review rules, so direct Payload access is for super admins only.
 */
export const StudyMaterials: CollectionConfig = {
  slug: 'study-materials',
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'track', 'board', 'studentClass', 'subject', 'status', 'updatedAt'],
  },
  access: {
    read: ({ req: { user } }) => isSuperAdminRole(user as any),
    create: ({ req: { user } }) => isSuperAdminRole(user as any),
    update: ({ req: { user } }) => isSuperAdminRole(user as any),
    delete: ({ req: { user } }) => isSuperAdminRole(user as any),
  },
  fields: [
    { name: 'title', type: 'text', required: true, maxLength: 240 },
    { name: 'track', type: 'select', required: true, defaultValue: 'school', options: [...STUDY_TRACKS], index: true },
    { name: 'board', type: 'select', options: [...STUDY_BOARDS], index: true, admin: { description: 'School material only.' } },
    { name: 'studentClass', type: 'select', options: [...STUDY_CLASSES], index: true, admin: { description: 'School material only.' } },
    { name: 'subject', type: 'text', maxLength: 100, index: true, admin: { description: 'School material only.' } },
    { name: 'chapter', type: 'relationship', relationTo: 'syllabus-chapters', index: true },
    { name: 'courseCategory', type: 'text', maxLength: 80, index: true, admin: { description: 'Online courses, e.g. Coding.' } },
    { name: 'courseName', type: 'text', maxLength: 120, index: true },
    { name: 'chapterNumber', type: 'number', min: 1, admin: { description: 'Chapter number, or lesson number in a course.' } },
    { name: 'chapterTitle', type: 'text', required: true, maxLength: 200 },
    { name: 'contentType', type: 'select', required: true, defaultValue: 'Chapter Notes', options: [...STUDY_CONTENT_TYPES] },
    { name: 'summary', type: 'textarea', maxLength: 2000 },
    {
      name: 'access',
      type: 'select',
      required: true,
      defaultValue: 'public',
      options: [...STUDY_ACCESS_LEVELS],
      index: true,
      admin: { description: 'private = premium for Wellfind students; never shown on the public website or public API.' },
    },
    { name: 'intro', type: 'textarea', maxLength: 2000, admin: { description: 'Opening paragraph of the article (plain text).' } },
    { name: 'learnPoints', type: 'json', admin: { description: 'List of "what you will learn" lines.' } },
    { name: 'keyPoints', type: 'json', admin: { description: 'List of key point lines shown after the body.' } },
    { name: 'questions', type: 'json', admin: { description: 'Practice questions: { type: mcq | short | long, text, options, answer, hint }.' } },
    { name: 'sections', type: 'json', admin: { description: 'Slide-by-slide module sections: { id, title, body, hinglishBody, summaryBody }.' } },
    { name: 'body', type: 'textarea', maxLength: 200000, admin: { description: 'Note HTML.' } },
    { name: 'urlSlug', type: 'text', maxLength: 90, index: true, admin: { description: 'Last part of the web address, for example chapter-3-light.' } },
    {
      name: 'publishedPath',
      type: 'text',
      unique: true,
      index: true,
      admin: { description: 'board/class/subject/slug while published, so one web address has one published note.' },
    },
    { name: 'metaTitle', type: 'text', maxLength: 120 },
    { name: 'metaDescription', type: 'textarea', maxLength: 320 },
    { name: 'focusKeyword', type: 'text', maxLength: 80 },
    { name: 'shareImage', type: 'text', maxLength: 1000, admin: { description: 'Picture shown when the page is shared.' } },
    { name: 'readingMinutes', type: 'number', min: 1 },
    { name: 'topicOrder', type: 'number', min: 1, admin: { description: 'Order of the topic inside its chapter.' } },
    { name: 'contentUpdatedAt', type: 'date', admin: { description: 'When the published text last changed.' } },
    { name: 'videos', type: 'json', admin: { description: 'List of { title, videoId } YouTube videos.' } },
    { name: 'attachmentUrl', type: 'text', maxLength: 1000, admin: { description: 'Old pasted links; the editor no longer adds them.' } },
    { name: 'status', type: 'select', required: true, defaultValue: 'draft', options: [...STUDY_STATUSES], index: true },
    { name: 'slotKey', type: 'text', index: true },
    {
      name: 'publishedSlot',
      type: 'text',
      unique: true,
      index: true,
      admin: { description: 'Equals slotKey while published, so one chapter and type has one published note.' },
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
