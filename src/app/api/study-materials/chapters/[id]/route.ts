import { studyHandler } from '@/lib/studyRoute'
import { studyChapters } from '@/services/studyMaterialService'

export const dynamic = 'force-dynamic'

export const PATCH = studyHandler({ id: true, body: true, message: 'Chapter saved.' }, async ({ actor, id, body }) => ({ doc: await studyChapters.rename(actor, id, body) }))

export const DELETE = studyHandler({ id: true, message: 'Chapter deleted.' }, ({ actor, id }) => studyChapters.remove(actor, id))
