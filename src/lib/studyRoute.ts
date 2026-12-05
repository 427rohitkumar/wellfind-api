import { apiError, apiSuccess, handleRouteError, parseJsonObject } from '@/lib/api'
import { parsePositiveIntId } from '@/lib/studentValidation'
import { resolveStudyActor, type StudyActor } from '@/services/studyMaterialService'

type Ctx = { actor: StudyActor; id: number; body: Record<string, unknown>; params: URLSearchParams }

/** Shared plumbing of the study material routes: who is asking, the id, the JSON body and errors. */
export function studyHandler(opts: { id?: boolean; body?: boolean; message: string; status?: number }, fn: (c: Ctx) => Promise<unknown>) {
  return async (request: Request, context?: { params: Promise<{ id?: string }> }): Promise<Response> => {
    try {
      const auth = await resolveStudyActor(request)
      if (!auth.ok) return auth.response
      let id = 0
      if (opts.id) {
        id = parsePositiveIntId((await context!.params).id ?? '') ?? 0
        if (!id) return apiError('Invalid ID.', 400)
      }
      let body: Record<string, unknown> = {}
      if (opts.body) {
        const parsed = await parseJsonObject(request)
        if (!parsed.ok) return parsed.response
        body = parsed.data
      }
      const data = await fn({ actor: auth.actor, id, body, params: new URL(request.url).searchParams })
      return apiSuccess(data, opts.message, opts.status ?? 200)
    } catch (err: unknown) {
      return handleRouteError(err, 'Study material request failed.')
    }
  }
}
