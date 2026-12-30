import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'enum_demo_requests_tracking_mode') THEN
        CREATE TYPE "enum_demo_requests_tracking_mode" AS ENUM ('basic', 'smart');
      END IF;
    END$$;

    ALTER TABLE "demo_requests"
      ADD COLUMN IF NOT EXISTS "base_monthly_fee" numeric,
      ADD COLUMN IF NOT EXISTS "tracking_mode" "enum_demo_requests_tracking_mode" DEFAULT 'basic',
      ADD COLUMN IF NOT EXISTS "teacher_offers_smart_tracking" boolean DEFAULT true,
      ADD COLUMN IF NOT EXISTS "smart_tracking_switched_at" timestamp(3) with time zone;

    CREATE INDEX IF NOT EXISTS "demo_requests_tracking_mode_idx"
      ON "demo_requests" ("tracking_mode");

    -- Backfill tracking_mode for already-active Smart Tracking students
    UPDATE "demo_requests"
      SET "tracking_mode" = 'smart'
      WHERE ("smart_tracking_enabled" = true OR "smart_tracking_status" = 'active')
        AND "tracking_mode" = 'basic';
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP INDEX IF EXISTS "demo_requests_tracking_mode_idx";
    ALTER TABLE "demo_requests"
      DROP COLUMN IF EXISTS "smart_tracking_switched_at",
      DROP COLUMN IF EXISTS "teacher_offers_smart_tracking",
      DROP COLUMN IF EXISTS "tracking_mode",
      DROP COLUMN IF EXISTS "base_monthly_fee";
    DROP TYPE IF EXISTS "enum_demo_requests_tracking_mode";
  `)
}
