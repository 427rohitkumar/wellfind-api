import { teacherHandler } from '@/lib/teacherRoute'
import { listAllocationFeedbacks } from '@/services/teacherFeedbackService'

/** GET /api/teacher-allocations/:id/feedbacks */
export const GET = teacherHandler(
  { message: 'Allocation feedbacks fetched.' },
  ({ payload, user, id }) => listAllocationFeedbacks(payload, user, id),
)
