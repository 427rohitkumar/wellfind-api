import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    DO $$ BEGIN
      CREATE TYPE "public"."enum_skill_courses_status" AS ENUM('published', 'draft');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    DO $$ BEGIN
      CREATE TYPE "public"."enum_course_enrollments_payment_status" AS ENUM('pending', 'paid', 'failed', 'refunded');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    DO $$ BEGIN
      CREATE TYPE "public"."enum_course_enrollments_payment_gateway" AS ENUM('razorpay', 'manual');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    DO $$ BEGIN
      CREATE TYPE "public"."enum_course_enrollments_status" AS ENUM('active', 'expired', 'cancelled');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    CREATE TABLE IF NOT EXISTS "skill_courses" (
      "id" serial PRIMARY KEY NOT NULL,
      "title" varchar NOT NULL,
      "subtitle" varchar,
      "slug" varchar NOT NULL,
      "category" varchar NOT NULL,
      "domain" varchar,
      "skill_level" varchar DEFAULT 'Beginner',
      "instructor_name" varchar,
      "instructor_bio" varchar,
      "thumbnail" varchar,
      "intro_video_url" varchar,
      "intro_video_source" varchar,
      "intro_video_duration" varchar,
      "tools_covered" jsonb,
      "hardware_req" varchar,
      "certificate_included" boolean DEFAULT true,
      "highlights" jsonb,
      "study_course_name" varchar,
      "plan_name" varchar DEFAULT 'Standard Plan',
      "duration_label" varchar DEFAULT '6 Months Access',
      "validity_days" numeric DEFAULT 180,
      "regular_price" numeric DEFAULT 0,
      "sale_price" numeric DEFAULT 0 NOT NULL,
      "razorpay_enabled" boolean DEFAULT true,
      "status" "enum_skill_courses_status" DEFAULT 'published',
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS "skill_courses_slug_idx" ON "skill_courses" USING btree ("slug");
    CREATE INDEX IF NOT EXISTS "skill_courses_category_idx" ON "skill_courses" USING btree ("category");
    CREATE INDEX IF NOT EXISTS "skill_courses_study_course_name_idx" ON "skill_courses" USING btree ("study_course_name");
    CREATE INDEX IF NOT EXISTS "skill_courses_status_idx" ON "skill_courses" USING btree ("status");
    CREATE INDEX IF NOT EXISTS "skill_courses_updated_at_idx" ON "skill_courses" USING btree ("updated_at");
    CREATE INDEX IF NOT EXISTS "skill_courses_created_at_idx" ON "skill_courses" USING btree ("created_at");

    CREATE TABLE IF NOT EXISTS "course_enrollments" (
      "id" serial PRIMARY KEY NOT NULL,
      "course_id" integer NOT NULL,
      "student_id" integer,
      "student_name" varchar NOT NULL,
      "student_email" varchar NOT NULL,
      "student_phone" varchar,
      "plan_name" varchar,
      "duration_label" varchar,
      "amount_paid" numeric DEFAULT 0,
      "currency" varchar DEFAULT 'INR',
      "payment_status" "enum_course_enrollments_payment_status" DEFAULT 'pending',
      "payment_gateway" "enum_course_enrollments_payment_gateway" DEFAULT 'razorpay',
      "razorpay_order_id" varchar,
      "razorpay_payment_id" varchar,
      "razorpay_signature" varchar,
      "purchased_at" timestamp(3) with time zone,
      "expires_at" timestamp(3) with time zone,
      "status" "enum_course_enrollments_status" DEFAULT 'active',
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
    );

    DO $$ BEGIN
      ALTER TABLE "course_enrollments" ADD CONSTRAINT "course_enrollments_course_id_skill_courses_id_fk"
        FOREIGN KEY ("course_id") REFERENCES "public"."skill_courses"("id") ON DELETE cascade ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    DO $$ BEGIN
      ALTER TABLE "course_enrollments" ADD CONSTRAINT "course_enrollments_student_id_users_id_fk"
        FOREIGN KEY ("student_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    CREATE INDEX IF NOT EXISTS "course_enrollments_course_idx" ON "course_enrollments" USING btree ("course_id");
    CREATE INDEX IF NOT EXISTS "course_enrollments_student_idx" ON "course_enrollments" USING btree ("student_id");
    CREATE INDEX IF NOT EXISTS "course_enrollments_student_email_idx" ON "course_enrollments" USING btree ("student_email");
    CREATE INDEX IF NOT EXISTS "course_enrollments_payment_status_idx" ON "course_enrollments" USING btree ("payment_status");
    CREATE INDEX IF NOT EXISTS "course_enrollments_razorpay_order_id_idx" ON "course_enrollments" USING btree ("razorpay_order_id");
    CREATE INDEX IF NOT EXISTS "course_enrollments_razorpay_payment_id_idx" ON "course_enrollments" USING btree ("razorpay_payment_id");
    CREATE INDEX IF NOT EXISTS "course_enrollments_purchased_at_idx" ON "course_enrollments" USING btree ("purchased_at");
    CREATE INDEX IF NOT EXISTS "course_enrollments_expires_at_idx" ON "course_enrollments" USING btree ("expires_at");
    CREATE INDEX IF NOT EXISTS "course_enrollments_status_idx" ON "course_enrollments" USING btree ("status");
    CREATE INDEX IF NOT EXISTS "course_enrollments_updated_at_idx" ON "course_enrollments" USING btree ("updated_at");
    CREATE INDEX IF NOT EXISTS "course_enrollments_created_at_idx" ON "course_enrollments" USING btree ("created_at");

    ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "skill_courses_id" integer;
    DO $$ BEGIN
      ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_skill_courses_fk"
        FOREIGN KEY ("skill_courses_id") REFERENCES "public"."skill_courses"("id") ON DELETE cascade ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_skill_courses_id_idx" ON "payload_locked_documents_rels" USING btree ("skill_courses_id");

    ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "course_enrollments_id" integer;
    DO $$ BEGIN
      ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_course_enrollments_fk"
        FOREIGN KEY ("course_enrollments_id") REFERENCES "public"."course_enrollments"("id") ON DELETE cascade ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_course_enrollments_id_idx" ON "payload_locked_documents_rels" USING btree ("course_enrollments_id");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "course_enrollments_id";
    ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "skill_courses_id";
    DROP TABLE IF EXISTS "course_enrollments" CASCADE;
    DROP TABLE IF EXISTS "skill_courses" CASCADE;
    DROP TYPE IF EXISTS "public"."enum_course_enrollments_status";
    DROP TYPE IF EXISTS "public"."enum_course_enrollments_payment_gateway";
    DROP TYPE IF EXISTS "public"."enum_course_enrollments_payment_status";
    DROP TYPE IF EXISTS "public"."enum_skill_courses_status";
  `)
}
