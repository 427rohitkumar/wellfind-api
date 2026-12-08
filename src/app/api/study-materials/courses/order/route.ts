import { studyHandler } from '@/lib/studyRoute'
import { reorderCourse } from '@/services/studyCourseService'

export const dynamic = 'force-dynamic'

/** `{ courseName, lessonIds }` sets the order of the lessons of a course (every lesson once). */
export const PATCH = studyHandler({ body: true, message: 'Order saved.' }, ({ actor, body }) => reorderCourse(actor, body))
