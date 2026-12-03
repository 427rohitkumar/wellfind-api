import { apiError, requireSuperAdmin } from '@/lib/api'
import { getLiveLogs, subscribeLiveLogs } from '@/lib/liveLogBuffer'

export const dynamic = 'force-dynamic'

/**
 * GET /api/admin/server-logs/stream
 * Real-time SSE stream of backend server logs (super_admin only).
 */
export async function GET(request: Request): Promise<Response> {
  const auth = await requireSuperAdmin(request)
  if (!auth.ok) return auth.response
  if (auth.user.role !== 'super_admin') {
    return apiError('Only super_admin can stream server logs.', 403)
  }

  const encoder = new TextEncoder()
  let cleanup: (() => void) | null = null

  const stream = new ReadableStream({
    start(controller) {
      const send = (event: string, data: unknown) => {
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`))
        } catch {
          // stream closed
        }
      }

      const initial = getLiveLogs({ tail: 200, order: 'asc' })
      send('init', initial)

      const unsub = subscribeLiveLogs((entry) => {
        send('log', entry)
      })

      const heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`: ping ${Date.now()}\n\n`))
        } catch {
          // ignore
        }
      }, 15_000)

      cleanup = () => {
        clearInterval(heartbeat)
        unsub()
      }

      request.signal.addEventListener('abort', () => {
        cleanup?.()
        try {
          controller.close()
        } catch {
          // ignore
        }
      })
    },
    cancel() {
      cleanup?.()
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  })
}
