import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "tuition_daily_sessions" (
      "id" serial PRIMARY KEY NOT NULL,
      "demo_request_id" integer NOT NULL REFERENCES "demo_requests"("id") ON DELETE cascade,
      "teacher_user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE cascade,
      "parent_user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE cascade,
      "session_date" varchar NOT NULL,
      "status" varchar DEFAULT 'in_progress' NOT NULL,
      "check_in_at" timestamp(3) with time zone,
      "check_in_lat" numeric,
      "check_in_lng" numeric,
      "distance_meters" numeric,
      "proximity_verified" boolean DEFAULT false,
      "check_out_at" timestamp(3) with time zone,
      "duration_minutes" numeric,
      "is_late" boolean DEFAULT false,
      "late_minutes" numeric DEFAULT 0,
      "topic_covered" varchar,
      "homework_assigned" varchar,
      "focus_level" varchar,
      "teacher_remarks" varchar,
      "homework_done" boolean DEFAULT false,
      "homework_done_at" timestamp(3) with time zone,
      "attachments" jsonb,
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
    );
    CREATE INDEX IF NOT EXISTS "tuition_daily_sessions_demo_request_idx" ON "tuition_daily_sessions" ("demo_request_id");
    CREATE INDEX IF NOT EXISTS "tuition_daily_sessions_teacher_user_idx" ON "tuition_daily_sessions" ("teacher_user_id");
    CREATE INDEX IF NOT EXISTS "tuition_daily_sessions_parent_user_idx" ON "tuition_daily_sessions" ("parent_user_id");
    CREATE INDEX IF NOT EXISTS "tuition_daily_sessions_date_idx" ON "tuition_daily_sessions" ("session_date");
    CREATE INDEX IF NOT EXISTS "tuition_daily_sessions_status_idx" ON "tuition_daily_sessions" ("status");

    CREATE TABLE IF NOT EXISTS "tuition_syllabus_items" (
      "id" serial PRIMARY KEY NOT NULL,
      "demo_request_id" integer NOT NULL REFERENCES "demo_requests"("id") ON DELETE cascade,
      "teacher_user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE cascade,
      "parent_user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE cascade,
      "board" varchar,
      "student_class" varchar,
      "subject" varchar NOT NULL,
      "chapter_title" varchar NOT NULL,
      "status" varchar DEFAULT 'not_started' NOT NULL,
      "progress_percent" numeric DEFAULT 0,
      "position" numeric DEFAULT 1,
      "completed_at" timestamp(3) with time zone,
      "notes" varchar,
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
    );
    CREATE INDEX IF NOT EXISTS "tuition_syllabus_items_demo_request_idx" ON "tuition_syllabus_items" ("demo_request_id");
    CREATE INDEX IF NOT EXISTS "tuition_syllabus_items_status_idx" ON "tuition_syllabus_items" ("status");

    CREATE TABLE IF NOT EXISTS "tuition_tests" (
      "id" serial PRIMARY KEY NOT NULL,
      "demo_request_id" integer NOT NULL REFERENCES "demo_requests"("id") ON DELETE cascade,
      "teacher_user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE cascade,
      "parent_user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE cascade,
      "title" varchar NOT NULL,
      "subject" varchar NOT NULL,
      "chapter_title" varchar,
      "test_type" varchar DEFAULT 'weekly' NOT NULL,
      "test_date" varchar NOT NULL,
      "marks_obtained" numeric NOT NULL,
      "max_marks" numeric NOT NULL,
      "percentage" numeric NOT NULL,
      "grade" varchar NOT NULL,
      "is_weak_topic" boolean DEFAULT false,
      "teacher_remarks" varchar,
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
    );
    CREATE INDEX IF NOT EXISTS "tuition_tests_demo_request_idx" ON "tuition_tests" ("demo_request_id");
    CREATE INDEX IF NOT EXISTS "tuition_tests_weak_idx" ON "tuition_tests" ("is_weak_topic");

    CREATE TABLE IF NOT EXISTS "tuition_fee_payments" (
      "id" serial PRIMARY KEY NOT NULL,
      "demo_request_id" integer NOT NULL REFERENCES "demo_requests"("id") ON DELETE cascade,
      "teacher_user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE cascade,
      "parent_user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE cascade,
      "month_key" varchar NOT NULL,
      "confirmed_classes" numeric DEFAULT 0,
      "expected_classes" numeric DEFAULT 0,
      "agreed_monthly_fee" numeric DEFAULT 0,
      "amount_due" numeric DEFAULT 0,
      "amount_paid" numeric NOT NULL,
      "payment_method" varchar DEFAULT 'upi' NOT NULL,
      "status" varchar DEFAULT 'paid' NOT NULL,
      "receipt_number" varchar UNIQUE,
      "reference_note" varchar,
      "paid_at" timestamp(3) with time zone,
      "marked_by_role" varchar NOT NULL,
      "parent_confirmed" boolean DEFAULT false,
      "parent_confirmed_at" timestamp(3) with time zone,
      "teacher_confirmed" boolean DEFAULT false,
      "teacher_confirmed_at" timestamp(3) with time zone,
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
    );
    CREATE INDEX IF NOT EXISTS "tuition_fee_payments_demo_request_idx" ON "tuition_fee_payments" ("demo_request_id");
    CREATE INDEX IF NOT EXISTS "tuition_fee_payments_month_idx" ON "tuition_fee_payments" ("month_key");

    CREATE TABLE IF NOT EXISTS "tuition_schedule_requests" (
      "id" serial PRIMARY KEY NOT NULL,
      "demo_request_id" integer NOT NULL REFERENCES "demo_requests"("id") ON DELETE cascade,
      "requested_by_id" integer NOT NULL REFERENCES "users"("id") ON DELETE cascade,
      "requested_by_role" varchar NOT NULL,
      "request_type" varchar NOT NULL,
      "original_date" varchar,
      "requested_date" varchar NOT NULL,
      "requested_slot" varchar,
      "reason" varchar NOT NULL,
      "status" varchar DEFAULT 'pending' NOT NULL,
      "response_note" varchar,
      "responded_at" timestamp(3) with time zone,
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
    );
    CREATE INDEX IF NOT EXISTS "tuition_schedule_requests_demo_request_idx" ON "tuition_schedule_requests" ("demo_request_id");
    CREATE INDEX IF NOT EXISTS "tuition_schedule_requests_status_idx" ON "tuition_schedule_requests" ("status");

    ALTER TABLE "payload_locked_documents_rels"
      ADD COLUMN IF NOT EXISTS "tuition_daily_sessions_id" integer,
      ADD COLUMN IF NOT EXISTS "tuition_syllabus_items_id" integer,
      ADD COLUMN IF NOT EXISTS "tuition_tests_id" integer,
      ADD COLUMN IF NOT EXISTS "tuition_fee_payments_id" integer,
      ADD COLUMN IF NOT EXISTS "tuition_schedule_requests_id" integer;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP TABLE IF EXISTS "tuition_schedule_requests" CASCADE;
    DROP TABLE IF EXISTS "tuition_fee_payments" CASCADE;
    DROP TABLE IF EXISTS "tuition_tests" CASCADE;
    DROP TABLE IF EXISTS "tuition_syllabus_items" CASCADE;
    DROP TABLE IF EXISTS "tuition_daily_sessions" CASCADE;
  `)
}
