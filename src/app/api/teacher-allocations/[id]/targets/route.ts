import { teacherHandler } from '@/lib/teacherRoute'
import { saveLearningTargets } from '@/services/teachingService'

/** PUT /api/teacher-allocations/:id/targets */
export const PUT = teacherHandler(
  { body: true, message: 'Learning targets saved.' },
  ({ payload, user, id, body }) => saveLearningTargets(payload, user, id, body),
)
