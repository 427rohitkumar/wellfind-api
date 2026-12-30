import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "demo_requests"
      ADD COLUMN IF NOT EXISTS "parent_fee_confirmed" boolean DEFAULT false,
      ADD COLUMN IF NOT EXISTS "parent_fee_confirmed_at" timestamp(3) with time zone;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "demo_requests"
      DROP COLUMN IF EXISTS "parent_fee_confirmed",
      DROP COLUMN IF EXISTS "parent_fee_confirmed_at";
  `)
}
