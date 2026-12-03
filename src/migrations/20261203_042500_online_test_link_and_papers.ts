import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    DO $$ BEGIN
      CREATE TYPE "public"."enum_enquiry_tests_online_test_submission_status" AS ENUM('not_started', 'in_progress', 'submitted');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    ALTER TABLE "enquiry_tests"
      ADD COLUMN IF NOT EXISTS "question_paper_id" integer,
      ADD COLUMN IF NOT EXISTS "online_test_token" varchar,
      ADD COLUMN IF NOT EXISTS "online_test_access_pin" varchar,
      ADD COLUMN IF NOT EXISTS "online_test_generated_at" timestamp(3) with time zone,
      ADD COLUMN IF NOT EXISTS "online_test_started_at" timestamp(3) with time zone,
      ADD COLUMN IF NOT EXISTS "online_test_submitted_at" timestamp(3) with time zone,
      ADD COLUMN IF NOT EXISTS "online_test_submission_status" "enum_enquiry_tests_online_test_submission_status" DEFAULT 'not_started',
      ADD COLUMN IF NOT EXISTS "online_test_answers" jsonb,
      ADD COLUMN IF NOT EXISTS "online_test_subjective_marks" jsonb,
      ADD COLUMN IF NOT EXISTS "online_test_objective_score" numeric,
      ADD COLUMN IF NOT EXISTS "online_test_subjective_score" numeric,
      ADD COLUMN IF NOT EXISTS "online_test_total_score" numeric,
      ADD COLUMN IF NOT EXISTS "online_test_max_score" numeric;

    CREATE UNIQUE INDEX IF NOT EXISTS "enquiry_tests_online_test_token_idx" ON "enquiry_tests" ("online_test_token");

    DO $$ BEGIN
      ALTER TABLE "enquiry_tests"
        ADD CONSTRAINT "enquiry_tests_question_paper_id_question_papers_id_fk"
        FOREIGN KEY ("question_paper_id") REFERENCES "public"."question_papers"("id") ON DELETE set null ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "enquiry_tests"
      DROP CONSTRAINT IF EXISTS "enquiry_tests_question_paper_id_question_papers_id_fk",
      DROP COLUMN IF EXISTS "question_paper_id",
      DROP COLUMN IF EXISTS "online_test_token",
      DROP COLUMN IF EXISTS "online_test_access_pin",
      DROP COLUMN IF EXISTS "online_test_generated_at",
      DROP COLUMN IF EXISTS "online_test_started_at",
      DROP COLUMN IF EXISTS "online_test_submitted_at",
      DROP COLUMN IF EXISTS "online_test_submission_status",
      DROP COLUMN IF EXISTS "online_test_answers",
      DROP COLUMN IF EXISTS "online_test_subjective_marks",
      DROP COLUMN IF EXISTS "online_test_objective_score",
      DROP COLUMN IF EXISTS "online_test_subjective_score",
      DROP COLUMN IF EXISTS "online_test_total_score",
      DROP COLUMN IF EXISTS "online_test_max_score";
    DROP TYPE IF EXISTS "public"."enum_enquiry_tests_online_test_submission_status";
  `)
}
