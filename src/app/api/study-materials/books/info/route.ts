import { studyHandler } from '@/lib/studyRoute'
import { setBookInfo } from '@/services/studyBookService'

export const dynamic = 'force-dynamic'

/** `{ board, studentClass, subject, thumbnail?, description? }` changes the cover picture and/or description of a book; an empty value clears it. */
export const PATCH = studyHandler({ body: true, message: 'Book saved.' }, ({ actor, body }) => setBookInfo(actor, body))
