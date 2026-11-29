import { teacherHandler } from '@/lib/teacherRoute'
import { createFeedbackLink } from '@/services/teacherFeedbackService'

/** POST /api/teacher-allocations/:id/feedback-link */
export const POST = teacherHandler(
  { message: 'Feedback link generated.' },
  ({ payload, user, id, request }) => createFeedbackLink(payload, user, id, request),
)
