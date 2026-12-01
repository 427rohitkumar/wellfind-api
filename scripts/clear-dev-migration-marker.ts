import { getPayload } from 'payload'
import config from '../src/payload.config'

/**
 * Clears Payload's `dev` push marker (`batch = -1`) from `payload_migrations`
 * so non-interactive CI/CD `payload migrate` never hangs on a confirmation prompt.
 */
async function main() {
  const payload = await getPayload({ config })
  const pool = (payload.db as { pool?: { query: (sql: string) => Promise<unknown> } })?.pool
  if (pool?.query) {
    await pool.query('DELETE FROM payload_migrations WHERE batch = -1').catch(() => undefined)
  }
  process.exit(0)
}

void main()
