import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import { apiSuccess, handleRouteError } from '@/lib/api'

/** No sign-in: the website reads published study material through these routes. */
export function publicStudyHandler(fn: (payload: Payload, params: URLSearchParams, id: string) => Promise<unknown>) {
  return async (request: Request, context?: { params: Promise<{ id?: string }> }): Promise<Response> => {
    try {
      const payload = await getPayload({ config })
      const id = (await context?.params)?.id ?? ''
      return apiSuccess(await fn(payload, new URL(request.url).searchParams, id), 'Study material loaded.')
    } catch (err: unknown) {
      return handleRouteError(err, 'Could not load study material.')
    }
  }
}
