import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

/** Course completion certificates, signatory settings and the certificate fields on courses and enrollments. */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "skill_courses" ADD COLUMN IF NOT EXISTS "certificate_min_quiz_score" numeric DEFAULT 0;
    ALTER TABLE "course_enrollments" ADD COLUMN IF NOT EXISTS "certificate_rejected_at" timestamp(3) with time zone;
    ALTER TABLE "course_enrollments" ADD COLUMN IF NOT EXISTS "certificate_rejection_reason" varchar;

    DO $$ BEGIN
      CREATE TYPE "public"."enum_course_certificates_status" AS ENUM('valid', 'revoked');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    CREATE TABLE IF NOT EXISTS "course_certificates" (
      "id" serial PRIMARY KEY NOT NULL,
      "certificate_id" varchar NOT NULL,
      "active_key" varchar,
      "enrollment_id" integer,
      "course_id" integer,
      "student_id" integer,
      "student_name" varchar NOT NULL,
      "course_name" varchar NOT NULL,
      "completion_date" timestamp(3) with time zone NOT NULL,
      "issue_date" timestamp(3) with time zone NOT NULL,
      "signatory_name" varchar NOT NULL,
      "signatory_designation" varchar NOT NULL,
      "verification_url" varchar NOT NULL,
      "status" "enum_course_certificates_status" DEFAULT 'valid' NOT NULL,
      "issued_by_id" integer,
      "revoked_by_id" integer,
      "revoked_at" timestamp(3) with time zone,
      "revocation_reason" varchar,
      "history" jsonb,
      "prefix" varchar DEFAULT 'wellfind/certificates',
      "_objectkey" varchar,
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "url" varchar,
      "thumbnail_u_r_l" varchar,
      "filename" varchar,
      "mime_type" varchar,
      "filesize" numeric,
      "width" numeric,
      "height" numeric,
      "focal_x" numeric,
      "focal_y" numeric
    );

    DO $$ BEGIN
      ALTER TABLE "course_certificates" ADD CONSTRAINT "course_certificates_enrollment_id_course_enrollments_id_fk"
        FOREIGN KEY ("enrollment_id") REFERENCES "public"."course_enrollments"("id") ON DELETE set null ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN
      ALTER TABLE "course_certificates" ADD CONSTRAINT "course_certificates_course_id_skill_courses_id_fk"
        FOREIGN KEY ("course_id") REFERENCES "public"."skill_courses"("id") ON DELETE set null ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN
      ALTER TABLE "course_certificates" ADD CONSTRAINT "course_certificates_student_id_users_id_fk"
        FOREIGN KEY ("student_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN
      ALTER TABLE "course_certificates" ADD CONSTRAINT "course_certificates_issued_by_id_users_id_fk"
        FOREIGN KEY ("issued_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN
      ALTER TABLE "course_certificates" ADD CONSTRAINT "course_certificates_revoked_by_id_users_id_fk"
        FOREIGN KEY ("revoked_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    CREATE UNIQUE INDEX IF NOT EXISTS "course_certificates_certificate_id_idx" ON "course_certificates" USING btree ("certificate_id");
    CREATE UNIQUE INDEX IF NOT EXISTS "course_certificates_active_key_idx" ON "course_certificates" USING btree ("active_key");
    CREATE UNIQUE INDEX IF NOT EXISTS "course_certificates_filename_idx" ON "course_certificates" USING btree ("filename");
    CREATE INDEX IF NOT EXISTS "course_certificates_enrollment_idx" ON "course_certificates" USING btree ("enrollment_id");
    CREATE INDEX IF NOT EXISTS "course_certificates_course_idx" ON "course_certificates" USING btree ("course_id");
    CREATE INDEX IF NOT EXISTS "course_certificates_student_idx" ON "course_certificates" USING btree ("student_id");
    CREATE INDEX IF NOT EXISTS "course_certificates_student_name_idx" ON "course_certificates" USING btree ("student_name");
    CREATE INDEX IF NOT EXISTS "course_certificates_course_name_idx" ON "course_certificates" USING btree ("course_name");
    CREATE INDEX IF NOT EXISTS "course_certificates_issue_date_idx" ON "course_certificates" USING btree ("issue_date");
    CREATE INDEX IF NOT EXISTS "course_certificates_status_idx" ON "course_certificates" USING btree ("status");
    CREATE INDEX IF NOT EXISTS "course_certificates_issued_by_idx" ON "course_certificates" USING btree ("issued_by_id");
    CREATE INDEX IF NOT EXISTS "course_certificates_revoked_by_idx" ON "course_certificates" USING btree ("revoked_by_id");
    CREATE INDEX IF NOT EXISTS "course_certificates_updated_at_idx" ON "course_certificates" USING btree ("updated_at");
    CREATE INDEX IF NOT EXISTS "course_certificates_created_at_idx" ON "course_certificates" USING btree ("created_at");

    CREATE TABLE IF NOT EXISTS "certificate_settings" (
      "id" serial PRIMARY KEY NOT NULL,
      "signatory_name" varchar,
      "signatory_designation" varchar,
      "updated_at" timestamp(3) with time zone,
      "created_at" timestamp(3) with time zone
    );

    ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "course_certificates_id" integer;
    DO $$ BEGIN
      ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_course_certificates_fk"
        FOREIGN KEY ("course_certificates_id") REFERENCES "public"."course_certificates"("id") ON DELETE cascade ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_course_certificates_id_idx" ON "payload_locked_documents_rels" USING btree ("course_certificates_id");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "course_certificates_id";
    DROP TABLE IF EXISTS "course_certificates" CASCADE;
    DROP TABLE IF EXISTS "certificate_settings" CASCADE;
    DROP TYPE IF EXISTS "public"."enum_course_certificates_status";
    ALTER TABLE "course_enrollments" DROP COLUMN IF EXISTS "certificate_rejected_at";
    ALTER TABLE "course_enrollments" DROP COLUMN IF EXISTS "certificate_rejection_reason";
    ALTER TABLE "skill_courses" DROP COLUMN IF EXISTS "certificate_min_quiz_score";
  `)
}
