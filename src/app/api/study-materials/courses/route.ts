import { studyHandler } from '@/lib/studyRoute'
import { deleteCourse, listCourses, saveCourse } from '@/services/studyCourseService'

export const dynamic = 'force-dynamic'

/** Course collections (Course Material) with lesson counts and progress; editors only. */
export const GET = studyHandler({ message: 'Courses loaded.' }, ({ actor }) => listCourses(actor))

/** `{ create: true, courseCategory, courseName, description?, thumbnail? }` makes a collection; without `create` it changes the description or picture of an existing one. */
export const POST = studyHandler({ body: true, message: 'Course saved.', status: 201 }, ({ actor, body }) => saveCourse(actor, { ...body, create: true }))
export const PATCH = studyHandler({ body: true, message: 'Course saved.' }, ({ actor, body }) => saveCourse(actor, { ...body, create: false }))

/** `?courseName=` removes an empty collection. */
export const DELETE = studyHandler({ message: 'Course deleted.' }, ({ actor, params }) => deleteCourse(actor, params))
