import { studyHandler } from '@/lib/studyRoute'
import { assignCourseToSkillCourses } from '@/services/studyCourseService'

export const dynamic = 'force-dynamic'

/** Connects a Content Manager StudyCourse collection to selected Course Management SkillCourses. */
export const PATCH = studyHandler({ body: true, message: 'Course assignment saved.' }, ({ actor, body }) =>
  assignCourseToSkillCourses(actor, body),
)
