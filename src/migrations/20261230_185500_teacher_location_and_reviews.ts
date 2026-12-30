import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    DO $$ BEGIN
      CREATE TYPE "public"."enum_teacher_enquiries_base_location_update_request_status" AS ENUM('none', 'pending', 'approved', 'rejected');
    EXCEPTION
      WHEN duplicate_object THEN null;
    END $$;

    ALTER TABLE "teacher_enquiries"
      ADD COLUMN IF NOT EXISTS "base_location_latitude" numeric,
      ADD COLUMN IF NOT EXISTS "base_location_longitude" numeric,
      ADD COLUMN IF NOT EXISTS "base_location_address" varchar,
      ADD COLUMN IF NOT EXISTS "base_location_service_radius_km" numeric,
      ADD COLUMN IF NOT EXISTS "base_location_locked" boolean DEFAULT false,
      ADD COLUMN IF NOT EXISTS "base_location_captured_at" timestamp(3) with time zone,
      ADD COLUMN IF NOT EXISTS "base_location_update_request_status" "enum_teacher_enquiries_base_location_update_request_status" DEFAULT 'none',
      ADD COLUMN IF NOT EXISTS "base_location_update_request_reason" varchar,
      ADD COLUMN IF NOT EXISTS "base_location_update_request_requested_at" timestamp(3) with time zone,
      ADD COLUMN IF NOT EXISTS "base_location_update_request_reviewed_at" timestamp(3) with time zone,
      ADD COLUMN IF NOT EXISTS "base_location_update_request_reviewed_by_id" integer,
      ADD COLUMN IF NOT EXISTS "base_location_update_request_admin_note" varchar;

    ALTER TABLE "teacher_profiles"
      ADD COLUMN IF NOT EXISTS "latitude" numeric,
      ADD COLUMN IF NOT EXISTS "longitude" numeric,
      ADD COLUMN IF NOT EXISTS "location_address" varchar,
      ADD COLUMN IF NOT EXISTS "service_radius_km" numeric,
      ADD COLUMN IF NOT EXISTS "saas_opt_in" boolean DEFAULT false,
      ADD COLUMN IF NOT EXISTS "saas_addon_fee" numeric DEFAULT 0,
      ADD COLUMN IF NOT EXISTS "sample_video_url" varchar,
      ADD COLUMN IF NOT EXISTS "teaching_highlight" varchar,
      ADD COLUMN IF NOT EXISTS "rating_avg" numeric DEFAULT 0,
      ADD COLUMN IF NOT EXISTS "review_count" numeric DEFAULT 0,
      ADD COLUMN IF NOT EXISTS "attendance_percent" numeric DEFAULT 100,
      ADD COLUMN IF NOT EXISTS "kyc_review_notes" varchar,
      ADD COLUMN IF NOT EXISTS "kyc_reviewed_at" timestamp(3) with time zone;

    CREATE INDEX IF NOT EXISTS "teacher_profiles_saas_opt_in_idx" ON "teacher_profiles" ("saas_opt_in");
    CREATE INDEX IF NOT EXISTS "teacher_profiles_is_live_on_map_idx" ON "teacher_profiles" ("is_live_on_map");

    CREATE TABLE IF NOT EXISTS "teacher_profiles_reviews" (
      "_order" integer NOT NULL,
      "_parent_id" integer NOT NULL,
      "id" varchar PRIMARY KEY NOT NULL,
      "parent_name" varchar,
      "rating" numeric,
      "comment" varchar,
      "created_at" timestamp(3) with time zone
    );

    CREATE INDEX IF NOT EXISTS "teacher_profiles_reviews_order_idx"
      ON "teacher_profiles_reviews" ("_order");
    CREATE INDEX IF NOT EXISTS "teacher_profiles_reviews_parent_id_idx"
      ON "teacher_profiles_reviews" ("_parent_id");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP TABLE IF EXISTS "teacher_profiles_reviews" CASCADE;
    DROP INDEX IF EXISTS "teacher_profiles_saas_opt_in_idx";
    ALTER TABLE "teacher_profiles"
      DROP COLUMN IF EXISTS "latitude",
      DROP COLUMN IF EXISTS "longitude",
      DROP COLUMN IF EXISTS "location_address",
      DROP COLUMN IF EXISTS "service_radius_km",
      DROP COLUMN IF EXISTS "saas_opt_in",
      DROP COLUMN IF EXISTS "saas_addon_fee",
      DROP COLUMN IF EXISTS "sample_video_url",
      DROP COLUMN IF EXISTS "teaching_highlight",
      DROP COLUMN IF EXISTS "rating_avg",
      DROP COLUMN IF EXISTS "review_count",
      DROP COLUMN IF EXISTS "attendance_percent",
      DROP COLUMN IF EXISTS "kyc_review_notes",
      DROP COLUMN IF EXISTS "kyc_reviewed_at";
    ALTER TABLE "teacher_enquiries"
      DROP COLUMN IF EXISTS "base_location_latitude",
      DROP COLUMN IF EXISTS "base_location_longitude",
      DROP COLUMN IF EXISTS "base_location_address",
      DROP COLUMN IF EXISTS "base_location_service_radius_km",
      DROP COLUMN IF EXISTS "base_location_locked",
      DROP COLUMN IF EXISTS "base_location_captured_at",
      DROP COLUMN IF EXISTS "base_location_update_request_status",
      DROP COLUMN IF EXISTS "base_location_update_request_reason",
      DROP COLUMN IF EXISTS "base_location_update_request_requested_at",
      DROP COLUMN IF EXISTS "base_location_update_request_reviewed_at",
      DROP COLUMN IF EXISTS "base_location_update_request_reviewed_by_id",
      DROP COLUMN IF EXISTS "base_location_update_request_admin_note";
    DROP TYPE IF EXISTS "public"."enum_teacher_enquiries_base_location_update_request_status";
  `)
}
