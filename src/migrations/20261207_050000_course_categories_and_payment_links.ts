import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    DO $$ BEGIN
      CREATE TYPE "public"."enum_skill_courses_main_category" AS ENUM('IT', 'Non-IT');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    ALTER TABLE "skill_courses"
      ADD COLUMN IF NOT EXISTS "main_category" "enum_skill_courses_main_category" DEFAULT 'IT';
    CREATE INDEX IF NOT EXISTS "skill_courses_main_category_idx" ON "skill_courses" USING btree ("main_category");

    ALTER TABLE "course_enrollments"
      ADD COLUMN IF NOT EXISTS "student_city" varchar,
      ADD COLUMN IF NOT EXISTS "notes" varchar,
      ADD COLUMN IF NOT EXISTS "payment_token" varchar;
    CREATE UNIQUE INDEX IF NOT EXISTS "course_enrollments_payment_token_idx" ON "course_enrollments" USING btree ("payment_token");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP INDEX IF EXISTS "course_enrollments_payment_token_idx";
    ALTER TABLE "course_enrollments"
      DROP COLUMN IF EXISTS "payment_token",
      DROP COLUMN IF EXISTS "notes",
      DROP COLUMN IF EXISTS "student_city";

    DROP INDEX IF EXISTS "skill_courses_main_category_idx";
    ALTER TABLE "skill_courses" DROP COLUMN IF EXISTS "main_category";
    DROP TYPE IF EXISTS "public"."enum_skill_courses_main_category";
  `)
}
