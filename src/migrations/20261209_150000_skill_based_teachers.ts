import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

/** Adds skill-based teacher category, track, skills, and assigned skill course IDs to teacher_profiles. */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "teacher_profiles" ADD COLUMN IF NOT EXISTS "teacher_category" varchar(40) DEFAULT 'normal';
    ALTER TABLE "teacher_profiles" ADD COLUMN IF NOT EXISTS "skill_track" varchar(20);
    ALTER TABLE "teacher_profiles" ADD COLUMN IF NOT EXISTS "skills" jsonb;
    ALTER TABLE "teacher_profiles" ADD COLUMN IF NOT EXISTS "assigned_skill_course_ids" jsonb;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "teacher_profiles" DROP COLUMN IF EXISTS "teacher_category";
    ALTER TABLE "teacher_profiles" DROP COLUMN IF EXISTS "skill_track";
    ALTER TABLE "teacher_profiles" DROP COLUMN IF EXISTS "skills";
    ALTER TABLE "teacher_profiles" DROP COLUMN IF EXISTS "assigned_skill_course_ids";
  `)
}
