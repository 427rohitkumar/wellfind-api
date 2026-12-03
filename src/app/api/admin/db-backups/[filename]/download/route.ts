import fs from 'fs/promises'
import { apiError, handleRouteError, requireSuperAdmin } from '@/lib/api'
import { resolveSafeBackupPath } from '@/lib/dbBackupService'

interface RouteContext {
  params: Promise<{ filename: string }>
}

/**
 * GET /api/admin/db-backups/:filename/download
 * Downloads a stored database backup file to the admin's local machine.
 */
export async function GET(request: Request, context: RouteContext): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    if (auth.user.role !== 'super_admin') {
      return apiError('Only super_admin can download database backups.', 403)
    }

    const { filename } = await context.params
    const safeName = decodeURIComponent(filename)
    const safePath = resolveSafeBackupPath(safeName)
    if (!safePath) {
      return apiError('Invalid backup filename.', 400)
    }

    const data = await fs.readFile(safePath).catch(() => null)
    if (!data) {
      return apiError('Backup file not found.', 404)
    }

    return new Response(new Uint8Array(data), {
      status: 200,
      headers: {
        'Content-Type': safeName.endsWith('.sql') ? 'application/sql; charset=utf-8' : 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${safeName}"`,
        'Content-Length': String(data.byteLength),
      },
    })
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to download backup file.')
  }
}
