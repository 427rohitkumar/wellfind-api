import { publicStudyHandler } from '@/lib/publicStudyRoute'
import { publicBook } from '@/services/studyBookService'

export const dynamic = 'force-dynamic'

/** The menu of one book: ?board=cbse&studentClass=class-5&subject=science. Public topics only. */
export const GET = publicStudyHandler((payload, params) => publicBook(payload, params))
