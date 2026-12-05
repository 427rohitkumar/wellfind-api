import type { CollectionConfig } from 'payload'
import { canRead, canWrite } from '@/lib/permissions'

export const paperCategories = ['psychology', 'interest', 'creativity', 'academic'] as const
export type PaperCategory = (typeof paperCategories)[number]

export const paperModes = ['both', 'physical', 'digital'] as const
export type PaperMode = (typeof paperModes)[number]

/** pending_review / rejected apply to teacher papers that need the Assessment Manager's approval. */
export const paperStatuses = ['draft', 'pending_review', 'published', 'rejected', 'archived'] as const
export type PaperStatus = (typeof paperStatuses)[number]

/** Growth Check-up: the paid admission assessment. Academic: class tests of tuition students. */
export const paperTestCategories = ['growth_checkup', 'academic'] as const
export type PaperTestCategory = (typeof paperTestCategories)[number]

export const paperTestTypes = ['weekly', 'monthly', 'unit', 'term', 'half_yearly', 'annual', 'practice', 'other'] as const
export type PaperTestType = (typeof paperTestTypes)[number]

export const ACADEMIC_CLASSES = ['UKG', 'Class 1', 'Class 2', 'Class 3', 'Class 4', 'Class 5', 'Class 6', 'Class 7', 'Class 8', 'Class 9', 'Class 10'] as const

/**
 * Class-wise and code-wise question papers managed by Assessment Manager.
 * Growth Check-up sections follow the 4 Wellfind areas (psychology, interest, creativity, academic);
 * academic papers are class + subject tests with free sections.
 */
export const QuestionPapers: CollectionConfig = {
  slug: 'question-papers',
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['code', 'title', 'studentClass', 'mode', 'status', 'updatedAt'],
  },
  access: {
    read: ({ req: { user } }) => canRead(user, 'question_papers') || canRead(user, 'tests'),
    create: ({ req: { user } }) => canWrite(user, 'question_papers'),
    update: ({ req: { user } }) => canWrite(user, 'question_papers'),
    delete: ({ req: { user } }) => canWrite(user, 'question_papers'),
  },
  fields: [
    { name: 'code', type: 'text', required: true, unique: true, index: true, maxLength: 40 },
    { name: 'title', type: 'text', required: true, maxLength: 160 },
    { name: 'testCategory', type: 'select', options: [...paperTestCategories], defaultValue: 'growth_checkup', required: true, index: true },
    { name: 'testType', type: 'select', options: [...paperTestTypes], admin: { description: 'Academic papers only.' } },
    { name: 'academicSession', type: 'text', maxLength: 10, admin: { description: 'Academic papers only, e.g. 2026-27.' } },
    { name: 'studentClass', type: 'text', required: true, index: true, maxLength: 40 },
    { name: 'board', type: 'text', index: true, maxLength: 40, admin: { description: 'Academic papers only.' } },
    { name: 'subject', type: 'text', maxLength: 60 },
    { name: 'chapters', type: 'relationship', relationTo: 'syllabus-chapters', hasMany: true },
    { name: 'topic', type: 'text', maxLength: 120 },
    { name: 'mode', type: 'select', options: [...paperModes], defaultValue: 'both', required: true },
    { name: 'status', type: 'select', options: [...paperStatuses], defaultValue: 'draft', required: true, index: true },
    { name: 'durationMinutes', type: 'number', defaultValue: 45, min: 5, max: 240 },
    { name: 'totalMarks', type: 'number', defaultValue: 100, min: 1, max: 500 },
    { name: 'instructions', type: 'textarea', maxLength: 2000 },
    { name: 'sections', type: 'json', required: true },
    { name: 'createdBy', type: 'relationship', relationTo: 'users' },
    { name: 'ownerTeacher', type: 'relationship', relationTo: 'users', index: true, admin: { description: 'Set when a teacher made this paper.' } },
    { name: 'reviewNote', type: 'textarea', maxLength: 1000 },
    { name: 'reviewedBy', type: 'relationship', relationTo: 'users' },
    { name: 'reviewedAt', type: 'date' },
    { name: 'libraryStatus', type: 'text', defaultValue: 'none', index: true, maxLength: 20, admin: { description: 'Teacher papers: none, requested, shared or declined. Published staff papers are always in the library.' } },
    { name: 'libraryNote', type: 'textarea', maxLength: 1000 },
    { name: 'assignedTeachers', type: 'relationship', relationTo: 'users', hasMany: true, admin: { description: 'Teachers who can use this paper with their own students.' } },
  ],
}
