import { publicStudyHandler } from '@/lib/publicStudyRoute'
import { publicNoteByPath } from '@/services/studyMaterialService'

export const dynamic = 'force-dynamic'

/** One published school note from its website address: ?board=cbse&studentClass=class-5&subject=science&slug=chapter-1-name */
export const GET = publicStudyHandler((payload, params) => publicNoteByPath(payload, params))
