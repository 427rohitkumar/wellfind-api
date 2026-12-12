import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

/** Adds student progress & interactive question submission tracking columns to course_enrollments. */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "course_enrollments" ADD COLUMN IF NOT EXISTS "completed_lesson_ids" jsonb;
    ALTER TABLE "course_enrollments" ADD COLUMN IF NOT EXISTS "question_submissions" jsonb;
    ALTER TABLE "course_enrollments" ADD COLUMN IF NOT EXISTS "completion_percent" numeric DEFAULT 0;
    ALTER TABLE "course_enrollments" ADD COLUMN IF NOT EXISTS "completed_lessons_count" numeric DEFAULT 0;
    ALTER TABLE "course_enrollments" ADD COLUMN IF NOT EXISTS "total_lessons_count" numeric DEFAULT 0;
    ALTER TABLE "course_enrollments" ADD COLUMN IF NOT EXISTS "completed_questions_count" numeric DEFAULT 0;
    ALTER TABLE "course_enrollments" ADD COLUMN IF NOT EXISTS "total_questions_count" numeric DEFAULT 0;
    ALTER TABLE "course_enrollments" ADD COLUMN IF NOT EXISTS "quiz_correct_count" numeric DEFAULT 0;
    ALTER TABLE "course_enrollments" ADD COLUMN IF NOT EXISTS "quiz_attempted_count" numeric DEFAULT 0;
    ALTER TABLE "course_enrollments" ADD COLUMN IF NOT EXISTS "last_lesson_id" varchar(60);
    ALTER TABLE "course_enrollments" ADD COLUMN IF NOT EXISTS "last_activity_at" timestamp(3) with time zone;
    ALTER TABLE "course_enrollments" ADD COLUMN IF NOT EXISTS "completed_at" timestamp(3) with time zone;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "course_enrollments" DROP COLUMN IF EXISTS "completed_lesson_ids";
    ALTER TABLE "course_enrollments" DROP COLUMN IF EXISTS "question_submissions";
    ALTER TABLE "course_enrollments" DROP COLUMN IF EXISTS "completion_percent";
    ALTER TABLE "course_enrollments" DROP COLUMN IF EXISTS "completed_lessons_count";
    ALTER TABLE "course_enrollments" DROP COLUMN IF EXISTS "total_lessons_count";
    ALTER TABLE "course_enrollments" DROP COLUMN IF EXISTS "completed_questions_count";
    ALTER TABLE "course_enrollments" DROP COLUMN IF EXISTS "total_questions_count";
    ALTER TABLE "course_enrollments" DROP COLUMN IF EXISTS "quiz_correct_count";
    ALTER TABLE "course_enrollments" DROP COLUMN IF EXISTS "quiz_attempted_count";
    ALTER TABLE "course_enrollments" DROP COLUMN IF EXISTS "last_lesson_id";
    ALTER TABLE "course_enrollments" DROP COLUMN IF EXISTS "last_activity_at";
    ALTER TABLE "course_enrollments" DROP COLUMN IF EXISTS "completed_at";
  `)
}
