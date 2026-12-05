import { studyHandler } from '@/lib/studyRoute'
import { studySummary } from '@/services/studyMaterialService'

export const dynamic = 'force-dynamic'

/** Numbers for the Content Manager dashboard. */
export const GET = studyHandler({ message: 'Summary loaded.' }, ({ actor }) => studySummary(actor))
