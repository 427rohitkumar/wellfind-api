import { publicStudyHandler } from '@/lib/publicStudyRoute'
import { publicNoteByPath } from '@/services/studyBookService'

export const dynamic = 'force-dynamic'

/** One published school note from its website address: ?board=cbse&studentClass=class-5&subject=science&chapter=chapter-1&slug=topic-name */
export const GET = publicStudyHandler((payload, params) => publicNoteByPath(payload, params))
