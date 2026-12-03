import { apiError, apiSuccess, handleRouteError, parseJsonObject, requireSuperAdmin } from '@/lib/api'
import {
  createBackup,
  getAutoBackupStatus,
  getBackupDir,
  listBackups,
  PRODUCTION_BACKUP_DIR,
} from '@/lib/dbBackupService'

/**
 * GET /api/admin/db-backups
 * Lists PostgreSQL backup files stored on the VPS/server.
 */
export async function GET(request: Request): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    if (auth.user.role !== 'super_admin') {
      return apiError('Only super_admin can view database backups.', 403)
    }

    const files = await listBackups()
    return apiSuccess(
      {
        files,
        backupDir: getBackupDir(),
        vpsBackupDir: PRODUCTION_BACKUP_DIR,
        autoBackup: getAutoBackupStatus(),
      },
      'Database backups fetched.',
    )
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to list database backups.')
  }
}

/**
 * POST /api/admin/db-backups
 * Creates a PostgreSQL backup on the VPS/server.
 * Body: { scope: 'full' | 'data_only', format: 'dump' | 'sql' }
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    if (auth.user.role !== 'super_admin') {
      return apiError('Only super_admin can create database backups.', 403)
    }

    const parsed = await parseJsonObject(request, { allowEmpty: true })
    if (!parsed.ok) return parsed.response

    const scope = parsed.data.scope === 'data_only' ? 'data_only' : 'full'
    const format = parsed.data.format === 'sql' ? 'sql' : 'dump'

    const file = await createBackup({ scope, format })
    return apiSuccess({ file }, 'Database backup created successfully.', 201)
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to create database backup.')
  }
}
