import { publicStudyHandler } from '@/lib/publicStudyRoute'
import { publicNote } from '@/services/studyMaterialService'

export const dynamic = 'force-dynamic'

/** One published note with the other notes of its subject or course. */
export const GET = publicStudyHandler((payload, _params, id) => publicNote(payload, id))
