import { teacherHandler } from '@/lib/teacherRoute'
import { updateStudentAddressByTeacher } from '@/services/teachingService'

/** PATCH /api/teacher-allocations/:id/address */
export const PATCH = teacherHandler(
  { body: true, message: 'Student address updated.' },
  ({ payload, user, id, body }) => updateStudentAddressByTeacher(payload, user, id, body),
)
