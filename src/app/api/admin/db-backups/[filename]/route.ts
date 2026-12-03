import { apiError, apiSuccess, handleRouteError, requireSuperAdmin } from '@/lib/api'
import { deleteBackup } from '@/lib/dbBackupService'

interface RouteContext {
  params: Promise<{ filename: string }>
}

/**
 * DELETE /api/admin/db-backups/:filename
 * Deletes a stored backup file from the VPS/server.
 */
export async function DELETE(request: Request, context: RouteContext): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    if (auth.user.role !== 'super_admin') {
      return apiError('Only super_admin can delete database backups.', 403)
    }

    const { filename } = await context.params
    const ok = await deleteBackup(decodeURIComponent(filename))
    if (!ok) {
      return apiError('Backup file not found or invalid filename.', 404)
    }
    return apiSuccess({ deleted: true, filename }, 'Backup deleted successfully.')
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to delete backup.')
  }
}
