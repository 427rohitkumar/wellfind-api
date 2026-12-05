import { publicStudyHandler } from '@/lib/publicStudyRoute'
import { publicCatalog } from '@/services/studyMaterialService'

export const dynamic = 'force-dynamic'

/** Boards, classes, subjects and courses that have published material. */
export const GET = publicStudyHandler((payload) => publicCatalog(payload))
