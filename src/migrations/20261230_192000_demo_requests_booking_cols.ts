import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    DO $$ BEGIN
      CREATE TYPE "public"."enum_demo_requests_booking_status" AS ENUM('none', 'parent_booked', 'confirmed', 'declined');
    EXCEPTION
      WHEN duplicate_object THEN null;
    END $$;

    ALTER TABLE "demo_requests"
      ADD COLUMN IF NOT EXISTS "booking_status" "enum_demo_requests_booking_status" DEFAULT 'none',
      ADD COLUMN IF NOT EXISTS "parent_booked_at" timestamp(3) with time zone,
      ADD COLUMN IF NOT EXISTS "confirmed_at" timestamp(3) with time zone,
      ADD COLUMN IF NOT EXISTS "class_started_at" timestamp(3) with time zone,
      ADD COLUMN IF NOT EXISTS "agreed_monthly_fee" numeric;

    CREATE INDEX IF NOT EXISTS "demo_requests_booking_status_idx" ON "demo_requests" ("booking_status");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP INDEX IF EXISTS "demo_requests_booking_status_idx";
    ALTER TABLE "demo_requests"
      DROP COLUMN IF EXISTS "booking_status",
      DROP COLUMN IF EXISTS "parent_booked_at",
      DROP COLUMN IF EXISTS "confirmed_at",
      DROP COLUMN IF EXISTS "class_started_at",
      DROP COLUMN IF EXISTS "agreed_monthly_fee";
    DROP TYPE IF EXISTS "public"."enum_demo_requests_booking_status";
  `)
}
