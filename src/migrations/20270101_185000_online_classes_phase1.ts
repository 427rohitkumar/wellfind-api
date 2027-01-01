import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    DO $$ BEGIN
      CREATE TYPE "public"."enum_teacher_profiles_teaching_mode" AS ENUM('offline', 'online', 'both');
    EXCEPTION
      WHEN duplicate_object THEN null;
    END $$;

    DO $$ BEGIN
      CREATE TYPE "public"."enum_demo_requests_class_mode" AS ENUM('offline', 'online', 'both');
    EXCEPTION
      WHEN duplicate_object THEN null;
    END $$;

    DO $$ BEGIN
      CREATE TYPE "public"."enum_tuition_daily_sessions_session_mode" AS ENUM('offline', 'online');
    EXCEPTION
      WHEN duplicate_object THEN null;
    END $$;

    ALTER TABLE "teacher_profiles"
      ADD COLUMN IF NOT EXISTS "teaching_mode" "enum_teacher_profiles_teaching_mode" DEFAULT 'offline';

    CREATE INDEX IF NOT EXISTS "teacher_profiles_teaching_mode_idx"
      ON "teacher_profiles" ("teaching_mode");

    ALTER TABLE "demo_requests"
      ADD COLUMN IF NOT EXISTS "class_mode" "enum_demo_requests_class_mode" DEFAULT 'offline',
      ADD COLUMN IF NOT EXISTS "default_meeting_link" varchar;

    CREATE INDEX IF NOT EXISTS "demo_requests_class_mode_idx"
      ON "demo_requests" ("class_mode");

    ALTER TABLE "tuition_daily_sessions"
      ADD COLUMN IF NOT EXISTS "session_mode" "enum_tuition_daily_sessions_session_mode" DEFAULT 'offline',
      ADD COLUMN IF NOT EXISTS "meeting_link" varchar;

    CREATE INDEX IF NOT EXISTS "tuition_daily_sessions_session_mode_idx"
      ON "tuition_daily_sessions" ("session_mode");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP INDEX IF EXISTS "tuition_daily_sessions_session_mode_idx";
    ALTER TABLE "tuition_daily_sessions"
      DROP COLUMN IF EXISTS "session_mode",
      DROP COLUMN IF EXISTS "meeting_link";

    DROP INDEX IF EXISTS "demo_requests_class_mode_idx";
    ALTER TABLE "demo_requests"
      DROP COLUMN IF EXISTS "class_mode",
      DROP COLUMN IF EXISTS "default_meeting_link";

    DROP INDEX IF EXISTS "teacher_profiles_teaching_mode_idx";
    ALTER TABLE "teacher_profiles"
      DROP COLUMN IF EXISTS "teaching_mode";

    DROP TYPE IF EXISTS "public"."enum_tuition_daily_sessions_session_mode";
    DROP TYPE IF EXISTS "public"."enum_demo_requests_class_mode";
    DROP TYPE IF EXISTS "public"."enum_teacher_profiles_teaching_mode";
  `)
}
