import { studyHandler } from '@/lib/studyRoute'
import { listBooks } from '@/services/studyBookService'

export const dynamic = 'force-dynamic'

/** Books (board + class + subject) the person may see, with chapter, topic and progress counts. */
export const GET = studyHandler({ message: 'Books loaded.' }, ({ actor }) => listBooks(actor))
