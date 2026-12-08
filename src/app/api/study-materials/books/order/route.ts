import { studyHandler } from '@/lib/studyRoute'
import { reorderBook } from '@/services/studyBookService'

export const dynamic = 'force-dynamic'

/** `{ board, studentClass, subject, chapterIds }` reorders chapters; `{ chapterId, topicIds }` reorders topics. */
export const PATCH = studyHandler({ body: true, message: 'Order saved.' }, ({ actor, body }) => reorderBook(actor, body))
