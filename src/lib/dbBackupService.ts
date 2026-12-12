import { execFile } from 'child_process'
import { promisify } from 'util'
import fs from 'fs/promises'
import path from 'path'

const execFileAsync = promisify(execFile)

export type BackupScope = 'full' | 'data_only'
export type BackupFormat = 'dump' | 'sql'

export interface BackupFileInfo {
  filename: string
  scope: BackupScope
  format: BackupFormat
  sizeBytes: number
  createdAt: string
}

const SAFE_FILENAME_RE = /^[a-zA-Z0-9._-]+\.(dump|sql)$/
export const PRODUCTION_BACKUP_DIR = '/opt/backups/wellfind/production/db'

export function getBackupDir(): string {
  const configured = process.env.BACKUP_DIR?.trim()
  if (configured) return path.resolve(configured)
  if (process.env.NODE_ENV === 'production') return PRODUCTION_BACKUP_DIR
  return path.resolve(process.cwd(), 'backups')
}

export function resolveSafeBackupPath(filename: string): string | null {
  if (!SAFE_FILENAME_RE.test(filename)) return null
  const dir = getBackupDir()
  const resolved = path.resolve(dir, filename)
  if (!resolved.startsWith(dir + path.sep) && resolved !== dir) return null
  return resolved
}

function parseMetaFromFilename(filename: string): { scope: BackupScope; format: BackupFormat } {
  const format: BackupFormat = filename.endsWith('.dump') ? 'dump' : 'sql'
  const scope: BackupScope = filename.includes('_data_only_') ? 'data_only' : 'full'
  return { scope, format }
}

export async function listBackups(): Promise<BackupFileInfo[]> {
  const dir = getBackupDir()
  await fs.mkdir(dir, { recursive: true })
  const entries = await fs.readdir(dir, { withFileTypes: true })
  const files: BackupFileInfo[] = []

  for (const entry of entries) {
    if (!entry.isFile() || !SAFE_FILENAME_RE.test(entry.name)) continue
    const fullPath = path.join(dir, entry.name)
    const stat = await fs.stat(fullPath)
    const { scope, format } = parseMetaFromFilename(entry.name)
    files.push({
      filename: entry.name,
      scope,
      format,
      sizeBytes: stat.size,
      createdAt: stat.mtime.toISOString(),
    })
  }

  return files.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
}

export async function createBackup(opts: {
  scope?: BackupScope
  format?: BackupFormat
  prefix?: 'wellfind' | 'wellfind_auto'
}): Promise<BackupFileInfo> {
  // The project-wide variable is DATABASE_URL; DATABASE_URI is kept as a legacy fallback.
  const dbUri = (process.env.DATABASE_URL || process.env.DATABASE_URI)?.trim()
  if (!dbUri) {
    throw new Error('DATABASE_URL is not configured on the server.')
  }

  const scope: BackupScope = opts.scope === 'data_only' ? 'data_only' : 'full'
  const format: BackupFormat = opts.format === 'sql' ? 'sql' : 'dump'
  const prefix = opts.prefix === 'wellfind_auto' ? 'wellfind_auto' : 'wellfind'

  const dir = getBackupDir()
  await fs.mkdir(dir, { recursive: true })

  const now = new Date()
  const stamp = now.toISOString().replace(/[-:]/g, '').replace('T', '_').slice(0, 15)
  const filename = `${prefix}_${scope}_${stamp}.${format}`
  const outPath = path.join(dir, filename)

  const args: string[] = [
    dbUri,
    '--no-owner',
    '--no-acl',
    ...(scope === 'data_only' ? ['--data-only'] : []),
    ...(format === 'dump' ? ['-Fc'] : ['-Fp']),
    '-f',
    outPath,
  ]

  try {
    await execFileAsync('pg_dump', args, { timeout: 120_000, maxBuffer: 10 * 1024 * 1024 })
  } catch (err: unknown) {
    await fs.unlink(outPath).catch(() => undefined)
    const msg = err instanceof Error ? err.message : 'pg_dump execution failed.'
    if (msg.includes('ENOENT')) {
      throw new Error('pg_dump utility is not installed in this runtime environment.')
    }
    throw new Error(`Database backup failed: ${msg}`)
  }

  const stat = await fs.stat(outPath)
  return {
    filename,
    scope,
    format,
    sizeBytes: stat.size,
    createdAt: stat.mtime.toISOString(),
  }
}

export async function deleteBackup(filename: string): Promise<boolean> {
  const safePath = resolveSafeBackupPath(filename)
  if (!safePath) return false
  try {
    await fs.unlink(safePath)
    return true
  } catch {
    return false
  }
}

const IST_OFFSET_MS = 330 * 60 * 1000
const AUTO_BACKUP_MAX_KEEP = 2

export function msUntilNextIstMidnight(nowMs = Date.now()): number {
  const istNow = new Date(nowMs + IST_OFFSET_MS)
  const nextIstMidnightUtc =
    Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate() + 1, 0, 0, 0, 0) -
    IST_OFFSET_MS
  return Math.max(1000, nextIstMidnightUtc - nowMs)
}

export function getAutoBackupStatus() {
  const enabled = process.env.NODE_ENV === 'production' || process.env.AUTO_BACKUP_ENABLED === 'true'
  return {
    enabled,
    nextRunAt: new Date(Date.now() + msUntilNextIstMidnight()).toISOString(),
    maxKeep: AUTO_BACKUP_MAX_KEEP,
    scheduleLabel: 'Daily 12:00 AM IST',
  }
}

export async function runAutoBackupAndPrune(maxKeep = AUTO_BACKUP_MAX_KEEP): Promise<{
  created: BackupFileInfo
  deleted: string[]
}> {
  const created = await createBackup({ scope: 'full', format: 'dump', prefix: 'wellfind_auto' })
  if (created.sizeBytes <= 0) {
    throw new Error(`Auto-backup created empty file (${created.filename}); skipping retention prune.`)
  }

  const all = await listBackups()
  const autoFiles = all.filter((f) => f.filename.startsWith('wellfind_auto_'))
  const toDelete = autoFiles.slice(Math.max(1, maxKeep))
  const deleted: string[] = []

  for (const old of toDelete) {
    const ok = await deleteBackup(old.filename)
    if (ok) deleted.push(old.filename)
  }

  return { created, deleted }
}

const g = globalThis as unknown as {
  __wfAutoBackupStarted?: boolean
  __wfAutoBackupRunning?: boolean
}

export function initAutoBackupScheduler(): void {
  const enabledInEnv = process.env.AUTO_BACKUP_ENABLED === 'true'
  if (process.env.NODE_ENV !== 'production' && !enabledInEnv) return
  if (g.__wfAutoBackupStarted) return
  g.__wfAutoBackupStarted = true

  const scheduleNext = () => {
    const delayMs = msUntilNextIstMidnight()
    const mins = Math.round(delayMs / 60000)
    console.info(`[auto-backup] Next daily DB backup scheduled in ${mins}m (00:00 IST)`)

    const timer = setTimeout(async () => {
      if (!g.__wfAutoBackupRunning) {
        g.__wfAutoBackupRunning = true
        try {
          const { created, deleted } = await runAutoBackupAndPrune(AUTO_BACKUP_MAX_KEEP)
          console.info(
            `[auto-backup] Created ${created.filename} (${created.sizeBytes} bytes)` +
              (deleted.length ? `; pruned old: ${deleted.join(', ')}` : ''),
          )
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : 'Unknown error'
          console.error(`[auto-backup] Daily backup failed (existing backups kept): ${msg}`)
        } finally {
          g.__wfAutoBackupRunning = false
        }
      }
      scheduleNext()
    }, delayMs)

    if (typeof timer.unref === 'function') timer.unref()
  }

  scheduleNext()
}
