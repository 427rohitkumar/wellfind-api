import { studyHandler } from '@/lib/studyRoute'
import { studyChapters } from '@/services/studyMaterialService'

export const dynamic = 'force-dynamic'

/** The shared chapter list, optionally for one board, class and subject. */
export const GET = studyHandler({ message: 'Chapters loaded.' }, async ({ actor, params }) => ({ docs: await studyChapters.list(actor, params) }))

export const POST = studyHandler({ body: true, status: 201, message: 'Chapters saved.' }, ({ actor, body }) => studyChapters.add(actor, body))
