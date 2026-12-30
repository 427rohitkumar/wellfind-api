import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "demo_requests"
      ADD COLUMN IF NOT EXISTS "smart_tracking_enabled" boolean DEFAULT false,
      ADD COLUMN IF NOT EXISTS "smart_tracking_fee" numeric DEFAULT 200,
      ADD COLUMN IF NOT EXISTS "smart_tracking_status" varchar DEFAULT 'inactive',
      ADD COLUMN IF NOT EXISTS "smart_tracking_activated_at" timestamp(3) with time zone,
      ADD COLUMN IF NOT EXISTS "smart_tracking_requested_by" varchar DEFAULT 'none',
      ADD COLUMN IF NOT EXISTS "smart_tracking_requested_at" timestamp(3) with time zone;

    CREATE INDEX IF NOT EXISTS "demo_requests_smart_tracking_enabled_idx" ON "demo_requests" ("smart_tracking_enabled");
    CREATE INDEX IF NOT EXISTS "demo_requests_smart_tracking_status_idx" ON "demo_requests" ("smart_tracking_status");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "demo_requests"
      DROP COLUMN IF EXISTS "smart_tracking_requested_at",
      DROP COLUMN IF EXISTS "smart_tracking_requested_by",
      DROP COLUMN IF EXISTS "smart_tracking_activated_at",
      DROP COLUMN IF EXISTS "smart_tracking_status",
      DROP COLUMN IF EXISTS "smart_tracking_fee",
      DROP COLUMN IF EXISTS "smart_tracking_enabled";
  `)
}
