import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    DO $$ BEGIN
      CREATE TYPE "public"."enum_student_enquiries_looking_for" AS ENUM('child', 'self');
    EXCEPTION
      WHEN duplicate_object THEN null;
    END $$;

    DO $$ BEGIN
      CREATE TYPE "public"."enum_teacher_profiles_teaching_schedule" AS ENUM('mon_fri', 'mon_sat', 'mon_sun', 'alternate');
    EXCEPTION
      WHEN duplicate_object THEN null;
    END $$;

    DO $$ BEGIN
      CREATE TYPE "public"."enum_teacher_profiles_plan_type" AS ENUM('6_months', '1_year');
    EXCEPTION
      WHEN duplicate_object THEN null;
    END $$;

    DO $$ BEGIN
      CREATE TYPE "public"."enum_demo_requests_status" AS ENUM('pending', 'accepted', 'declined', 'cancelled');
    EXCEPTION
      WHEN duplicate_object THEN null;
    END $$;

    ALTER TABLE "student_enquiries"
      ADD COLUMN IF NOT EXISTS "board" varchar,
      ADD COLUMN IF NOT EXISTS "looking_for" "enum_student_enquiries_looking_for" DEFAULT 'child',
      ADD COLUMN IF NOT EXISTS "latitude" numeric,
      ADD COLUMN IF NOT EXISTS "longitude" numeric,
      ADD COLUMN IF NOT EXISTS "location_address" varchar,
      ADD COLUMN IF NOT EXISTS "parent_user_id" integer;

    ALTER TABLE "teacher_profiles"
      ADD COLUMN IF NOT EXISTS "boards" varchar,
      ADD COLUMN IF NOT EXISTS "expected_monthly_fee" varchar,
      ADD COLUMN IF NOT EXISTS "teaching_schedule" "enum_teacher_profiles_teaching_schedule" DEFAULT 'mon_sat',
      ADD COLUMN IF NOT EXISTS "plan_type" "enum_teacher_profiles_plan_type",
      ADD COLUMN IF NOT EXISTS "is_live_on_map" boolean DEFAULT false;

    CREATE TABLE IF NOT EXISTS "teacher_profiles_class_fee_matrix" (
      "_order" integer NOT NULL,
      "_parent_id" integer NOT NULL,
      "id" varchar PRIMARY KEY NOT NULL,
      "student_class" varchar NOT NULL,
      "board" varchar NOT NULL,
      "monthly_fee" numeric NOT NULL
    );

    CREATE INDEX IF NOT EXISTS "teacher_profiles_class_fee_matrix_order_idx"
      ON "teacher_profiles_class_fee_matrix" ("_order");
    CREATE INDEX IF NOT EXISTS "teacher_profiles_class_fee_matrix_parent_id_idx"
      ON "teacher_profiles_class_fee_matrix" ("_parent_id");

    CREATE TABLE IF NOT EXISTS "demo_requests" (
      "id" serial PRIMARY KEY NOT NULL,
      "parent_user_id" integer NOT NULL,
      "requirement_id" integer,
      "teacher_id" integer NOT NULL,
      "teacher_user_id" integer,
      "status" "enum_demo_requests_status" DEFAULT 'pending' NOT NULL,
      "preferred_slot" varchar,
      "parent_note" varchar,
      "teacher_note" varchar,
      "responded_at" timestamp(3) with time zone,
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
    );

    CREATE INDEX IF NOT EXISTS "demo_requests_parent_user_idx" ON "demo_requests" ("parent_user_id");
    CREATE INDEX IF NOT EXISTS "demo_requests_teacher_idx" ON "demo_requests" ("teacher_id");
    CREATE INDEX IF NOT EXISTS "demo_requests_status_idx" ON "demo_requests" ("status");

    ALTER TABLE "payload_locked_documents_rels"
      ADD COLUMN IF NOT EXISTS "demo_requests_id" integer;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP TABLE IF EXISTS "demo_requests" CASCADE;
    DROP TABLE IF EXISTS "teacher_profiles_class_fee_matrix" CASCADE;
  `)
}
