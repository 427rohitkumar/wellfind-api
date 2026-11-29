import { teacherHandler } from '@/lib/teacherRoute'
import { createProgressReportLink } from '@/services/teachingService'

/** POST /api/teacher-allocations/:id/report-link */
export const POST = teacherHandler(
  { message: 'Progress report link ready.' },
  ({ payload, user, id, request }) => createProgressReportLink(payload, user, id, request),
)
