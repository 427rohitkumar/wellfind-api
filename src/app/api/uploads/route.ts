import { apiError, apiSuccess, handleRouteError, requireActiveUser } from '@/lib/api'
import { canWrite } from '@/lib/permissions'
import { resolveStudyActor } from '@/services/studyMaterialService'
import {
  deleteStudyAudio,
  deleteStudyPlayer,
  listOwnDocuments,
  signStudyPlayerUpload,
  uploadAvatar,
  uploadDocument,
  uploadCourseThumbnail,
  uploadCourseVideo,
  uploadStudyAudio,
  uploadStudyImage,
  uploadStudyPlayer,
} from '@/services/uploadService'

/**
 * POST /api/uploads (multipart/form-data) for any signed-in user (admin or teacher).
 *   file     the file
 *   purpose  "avatar" | "document" | "course-thumbnail" | "course-video" | "study-image"
 *            (study-image is a diagram inside a study note: study material editors and approved teachers)
 *            (course purposes also need write access to the `courses` module)
 *   label, category  optional, documents only
 */
export async function POST(request: Request): Promise<Response> {
  try {
    // Authenticate before reading the body, so anonymous callers cannot make the server buffer files.
    const auth = await requireActiveUser(request)
    if (!auth.ok) return auth.response

    let formData: FormData
    try {
      formData = await request.formData()
    } catch {
      return apiError('Invalid upload. Send multipart/form-data.', 400)
    }
    const purpose = String(formData.get('purpose') || 'document')

    const isThumbnail = purpose === 'course-thumbnail' || purpose === 'thumbnail'
    const isVideo = purpose === 'course-video' || purpose === 'video'
    if (isThumbnail || isVideo) {
      if (!canWrite(auth.user, 'courses')) return apiError('You do not have access to this area.', 403)
      if (isThumbnail) return apiSuccess(await uploadCourseThumbnail(formData), 'Thumbnail uploaded to Cloudinary successfully.', 201)
      return apiSuccess(await uploadCourseVideo(formData), 'Intro video uploaded to Cloudinary successfully.', 201)
    }

    if (purpose === 'study-image') {
      const actor = await resolveStudyActor(request)
      if (!actor.ok) return actor.response
      return apiSuccess(await uploadStudyImage(auth.payload, auth.user, formData), 'Image uploaded.', 201)
    }

    if (purpose === 'study-audio') {
      const actor = await resolveStudyActor(request)
      if (!actor.ok) return actor.response
      return apiSuccess(await uploadStudyAudio(auth.payload, auth.user, formData), 'Audio uploaded.', 201)
    }

    if (purpose === 'study-player' || purpose === 'course-player') {
      const hasCourseWrite = canWrite(auth.user, 'courses')
      if (!hasCourseWrite) {
        const actor = await resolveStudyActor(request)
        if (!actor.ok) return actor.response
      }
      return apiSuccess(await uploadStudyPlayer(auth.payload, auth.user, formData), 'Interactive video player uploaded.', 201)
    }

    if (purpose === 'avatar') return apiSuccess(await uploadAvatar(auth.payload, auth.user, formData), 'Profile photo updated.', 201)
    if (purpose === 'document') return apiSuccess(await uploadDocument(auth.payload, auth.user, formData), 'File uploaded.', 201)
    return apiError("purpose must be 'avatar', 'document', 'course-thumbnail', 'course-video' or 'study-image'.", 400, [{ field: 'purpose', message: 'Invalid purpose.' }])
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to upload the file.')
  }
}

/** GET /api/uploads: the caller's documents, or ?action=sign&purpose=study-player for direct Cloudinary upload signature. */
export async function GET(request: Request): Promise<Response> {
  try {
    const auth = await requireActiveUser(request)
    if (!auth.ok) return auth.response
    const params = new URL(request.url).searchParams
    if (
      params.get('action') === 'sign' &&
      (params.get('purpose') === 'study-player' || params.get('purpose') === 'course-player')
    ) {
      if (!canWrite(auth.user, 'courses')) {
        const actor = await resolveStudyActor(request)
        if (!actor.ok) return actor.response
      }
      const chunks = Number(params.get('chunks') || 1)
      return apiSuccess(
        signStudyPlayerUpload(params.get('filename') || undefined, chunks),
        'Upload signature generated.',
      )
    }
    const userId = Number(params.get('userId'))
    return apiSuccess(await listOwnDocuments(auth.payload, auth.user, Number.isInteger(userId) && userId > 0 ? userId : undefined), 'Files fetched successfully.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to fetch files.')
  }
}

/** DELETE /api/uploads?purpose=study-audio&url=... : removes an uploaded study audio file from Cloudinary/media. */
export async function DELETE(request: Request): Promise<Response> {
  try {
    const auth = await requireActiveUser(request)
    if (!auth.ok) return auth.response

    const reqUrl = new URL(request.url)
    let purpose = reqUrl.searchParams.get('purpose') || ''
    let url = reqUrl.searchParams.get('url') || ''
    if (!url) {
      try {
        const body = (await request.json()) as { purpose?: string; url?: string }
        if (body?.purpose) purpose = body.purpose
        if (body?.url) url = body.url
      } catch {
        // ignore empty body
      }
    }

    if (purpose !== 'study-audio' && purpose !== 'study-player' && purpose !== 'course-player') {
      return apiError("purpose must be 'study-audio', 'study-player', or 'course-player'.", 400, [{ field: 'purpose', message: 'Invalid purpose.' }])
    }
    if (purpose === 'study-audio' || !canWrite(auth.user, 'courses')) {
      const actor = await resolveStudyActor(request)
      if (!actor.ok) return actor.response
    }
    const result =
      purpose === 'study-player' || purpose === 'course-player'
        ? await deleteStudyPlayer(auth.payload, url)
        : await deleteStudyAudio(auth.payload, url)
    return apiSuccess(result, 'File deleted.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to delete the file.')
  }
}
