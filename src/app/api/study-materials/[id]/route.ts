import { studyHandler } from '@/lib/studyRoute'
import { deleteStudyMaterial, getStudyMaterial, updateStudyMaterial } from '@/services/studyMaterialService'

export const dynamic = 'force-dynamic'

/** One note with its text and videos. */
export const GET = studyHandler({ id: true, message: 'Study material loaded.' }, async ({ actor, id }) => ({ doc: await getStudyMaterial(actor, id) }))

/** Edit, submit, publish, reject or move back to draft (`action`). */
export const PATCH = studyHandler({ id: true, body: true, message: 'Study material updated.' }, async ({ actor, id, body }) => ({ doc: await updateStudyMaterial(actor, id, body) }))

export const DELETE = studyHandler({ id: true, message: 'Study material deleted.' }, ({ actor, id }) => deleteStudyMaterial(actor, id))
