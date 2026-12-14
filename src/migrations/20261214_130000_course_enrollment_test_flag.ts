import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

/** Adds is_test_record flag on course_enrollments so test students can be excluded from real business revenue. */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "course_enrollments" ADD COLUMN IF NOT EXISTS "is_test_record" boolean DEFAULT false;
    CREATE INDEX IF NOT EXISTS "course_enrollments_is_test_record_idx" ON "course_enrollments" ("is_test_record");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP INDEX IF EXISTS "course_enrollments_is_test_record_idx";
    ALTER TABLE "course_enrollments" DROP COLUMN IF EXISTS "is_test_record";
  `)
}
