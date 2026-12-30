import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "tuition_daily_sessions"
      ADD COLUMN IF NOT EXISTS "voice_summary_url" varchar;

    ALTER TABLE "tuition_syllabus_items"
      ADD COLUMN IF NOT EXISTS "teacher_checked" boolean DEFAULT false,
      ADD COLUMN IF NOT EXISTS "teacher_checked_at" timestamp(3) with time zone,
      ADD COLUMN IF NOT EXISTS "student_checked" boolean DEFAULT false,
      ADD COLUMN IF NOT EXISTS "student_checked_at" timestamp(3) with time zone;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "tuition_daily_sessions"
      DROP COLUMN IF EXISTS "voice_summary_url";

    ALTER TABLE "tuition_syllabus_items"
      DROP COLUMN IF EXISTS "teacher_checked",
      DROP COLUMN IF EXISTS "teacher_checked_at",
      DROP COLUMN IF EXISTS "student_checked",
      DROP COLUMN IF EXISTS "student_checked_at";
  `)
}
