import { studyHandler } from '@/lib/studyRoute'
import { courseDetail } from '@/services/studyCourseService'

export const dynamic = 'force-dynamic'

/** One course collection (`?courseName=`) with its lessons in order. */
export const GET = studyHandler({ message: 'Course loaded.' }, ({ actor, params }) => courseDetail(actor, params))
