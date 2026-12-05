import { publicStudyHandler } from '@/lib/publicStudyRoute'
import { publicList } from '@/services/studyMaterialService'

export const dynamic = 'force-dynamic'

/** Published notes: ?track=&board=&studentClass=&subject=&courseName=&search= */
export const GET = publicStudyHandler((payload, params) => publicList(payload, params))
