import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "demo_requests"
      ADD COLUMN IF NOT EXISTS "demo_days" numeric DEFAULT 2;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "demo_requests"
      DROP COLUMN IF EXISTS "demo_days";
  `)
}
