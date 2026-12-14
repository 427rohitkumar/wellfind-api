import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "student_learning_sessions" (
      "id" serial PRIMARY KEY NOT NULL,
      "student_id" integer NOT NULL,
      "course_id" integer,
      "enrollment_id" integer,
      "lesson_id" varchar,
      "session_date" varchar NOT NULL,
      "started_at" timestamp(3) with time zone NOT NULL,
      "last_active_at" timestamp(3) with time zone NOT NULL,
      "duration_seconds" numeric DEFAULT 0,
      "start_hour_ist" numeric,
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
    );

    DO $$ BEGIN
      ALTER TABLE "student_learning_sessions" ADD CONSTRAINT "student_learning_sessions_student_id_users_id_fk"
        FOREIGN KEY ("student_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    DO $$ BEGIN
      ALTER TABLE "student_learning_sessions" ADD CONSTRAINT "student_learning_sessions_course_id_skill_courses_id_fk"
        FOREIGN KEY ("course_id") REFERENCES "public"."skill_courses"("id") ON DELETE set null ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    DO $$ BEGIN
      ALTER TABLE "student_learning_sessions" ADD CONSTRAINT "student_learning_sessions_enrollment_id_course_enrollments_id_fk"
        FOREIGN KEY ("enrollment_id") REFERENCES "public"."course_enrollments"("id") ON DELETE set null ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    CREATE INDEX IF NOT EXISTS "student_learning_sessions_student_idx" ON "student_learning_sessions" USING btree ("student_id");
    CREATE INDEX IF NOT EXISTS "student_learning_sessions_course_idx" ON "student_learning_sessions" USING btree ("course_id");
    CREATE INDEX IF NOT EXISTS "student_learning_sessions_enrollment_idx" ON "student_learning_sessions" USING btree ("enrollment_id");
    CREATE INDEX IF NOT EXISTS "student_learning_sessions_date_idx" ON "student_learning_sessions" USING btree ("session_date");
    CREATE INDEX IF NOT EXISTS "student_learning_sessions_started_at_idx" ON "student_learning_sessions" USING btree ("started_at");
    CREATE INDEX IF NOT EXISTS "student_learning_sessions_last_active_idx" ON "student_learning_sessions" USING btree ("last_active_at");
    CREATE INDEX IF NOT EXISTS "student_learning_sessions_hour_idx" ON "student_learning_sessions" USING btree ("start_hour_ist");

    ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "student_learning_sessions_id" integer;
    DO $$ BEGIN
      ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_student_learning_sessions_fk"
        FOREIGN KEY ("student_learning_sessions_id") REFERENCES "public"."student_learning_sessions"("id") ON DELETE cascade ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_student_learning_sessions_id_idx"
      ON "payload_locked_documents_rels" USING btree ("student_learning_sessions_id");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP INDEX IF EXISTS "payload_locked_documents_rels_student_learning_sessions_id_idx";
    ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_student_learning_sessions_fk";
    ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "student_learning_sessions_id";
    DROP TABLE IF EXISTS "student_learning_sessions" CASCADE;
  `)
}
