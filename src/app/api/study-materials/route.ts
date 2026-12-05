import { studyHandler } from '@/lib/studyRoute'
import { createStudyMaterial, listStudyMaterials } from '@/services/studyMaterialService'

export const dynamic = 'force-dynamic'

/** List. Super admin and Content Managers see everything; teachers see published material and their own. */
export const GET = studyHandler({ message: 'Study materials loaded.' }, ({ actor, params }) => listStudyMaterials(actor, params))

/** Create. Teachers save drafts or send them for review. */
export const POST = studyHandler({ body: true, status: 201, message: 'Study material saved.' }, async ({ actor, body }) => ({ doc: await createStudyMaterial(actor, body) }))
