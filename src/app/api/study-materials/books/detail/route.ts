import { studyHandler } from '@/lib/studyRoute'
import { bookDetail } from '@/services/studyBookService'

export const dynamic = 'force-dynamic'

/** One book: ?board=CBSE&studentClass=Class 5&subject=Science. Chapters with topics and practice questions. */
export const GET = studyHandler({ message: 'Book loaded.' }, ({ actor, params }) => bookDetail(actor, params))
