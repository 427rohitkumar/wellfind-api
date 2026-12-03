import type { CollectionConfig } from 'payload'
import { canRead, canWrite } from '@/lib/permissions'

export const paperCategories = ['psychology', 'interest', 'creativity', 'academic'] as const
export type PaperCategory = (typeof paperCategories)[number]

export const paperModes = ['both', 'physical', 'digital'] as const
export type PaperMode = (typeof paperModes)[number]

export const paperStatuses = ['draft', 'published', 'archived'] as const
export type PaperStatus = (typeof paperStatuses)[number]

/**
 * Class-wise and code-wise assessment question papers managed by Assessment Manager.
 * Sections follow the 4 core Wellfind dimensions: Psychology, Interest, Creativity, Academic.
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
    { name: 'studentClass', type: 'text', required: true, index: true, maxLength: 40 },
    { name: 'mode', type: 'select', options: [...paperModes], defaultValue: 'both', required: true },
    { name: 'status', type: 'select', options: [...paperStatuses], defaultValue: 'draft', required: true, index: true },
    { name: 'durationMinutes', type: 'number', defaultValue: 45, min: 5, max: 240 },
    { name: 'totalMarks', type: 'number', defaultValue: 100, min: 1, max: 500 },
    { name: 'instructions', type: 'textarea', maxLength: 2000 },
    { name: 'sections', type: 'json', required: true },
    { name: 'createdBy', type: 'relationship', relationTo: 'users' },
  ],
}
