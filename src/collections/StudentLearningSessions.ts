import type { CollectionConfig } from 'payload'
import { canRead } from '@/lib/permissions'

/**
 * Tracks active learning sessions in the Student Portal (`wellfind-students`).
 * Written via `POST /api/student/activity/heartbeat` (overrideAccess).
 */
export const StudentLearningSessions: CollectionConfig = {
  slug: 'student-learning-sessions',
  admin: {
    useAsTitle: 'sessionDate',
    defaultColumns: ['student', 'course', 'sessionDate', 'durationSeconds', 'lastActiveAt'],
  },
  access: {
    read: ({ req: { user } }) => {
      if (!user) return false
      return canRead(user, 'courses') || { student: { equals: user.id } }
    },
    create: () => false,
    update: () => false,
    delete: () => false,
  },
  fields: [
    { name: 'student', type: 'relationship', relationTo: 'users', required: true, index: true },
    { name: 'course', type: 'relationship', relationTo: 'skill-courses' as any, index: true },
    { name: 'enrollment', type: 'relationship', relationTo: 'course-enrollments' as any, index: true },
    { name: 'lessonId', type: 'text', maxLength: 80 },
    /** YYYY-MM-DD in Asia/Kolkata */
    { name: 'sessionDate', type: 'text', required: true, index: true, maxLength: 16 },
    { name: 'startedAt', type: 'date', required: true, index: true },
    { name: 'lastActiveAt', type: 'date', required: true, index: true },
    { name: 'durationSeconds', type: 'number', defaultValue: 0, min: 0 },
    /** 0..23 hour in Asia/Kolkata when session started */
    { name: 'startHourIst', type: 'number', min: 0, max: 23, index: true },
  ],
}
