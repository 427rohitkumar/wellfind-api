import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "demo_requests"
      ADD COLUMN IF NOT EXISTS "demo_dates_completed" jsonb DEFAULT '[]'::jsonb;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "demo_requests"
      DROP COLUMN IF EXISTS "demo_dates_completed";
  `)
}
