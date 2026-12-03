import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TYPE "public"."enum_users_role" ADD VALUE IF NOT EXISTS 'assessment_manager';
    ALTER TYPE "public"."enum_users_roles" ADD VALUE IF NOT EXISTS 'assessment_manager';

    DO $$ BEGIN
      CREATE TYPE "public"."enum_question_papers_mode" AS ENUM('both', 'physical', 'digital');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    DO $$ BEGIN
      CREATE TYPE "public"."enum_question_papers_status" AS ENUM('draft', 'published', 'archived');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    CREATE TABLE IF NOT EXISTS "question_papers" (
      "id" serial PRIMARY KEY NOT NULL,
      "code" varchar NOT NULL,
      "title" varchar NOT NULL,
      "student_class" varchar NOT NULL,
      "mode" "enum_question_papers_mode" DEFAULT 'both' NOT NULL,
      "status" "enum_question_papers_status" DEFAULT 'draft' NOT NULL,
      "duration_minutes" numeric DEFAULT 45,
      "total_marks" numeric DEFAULT 100,
      "instructions" varchar,
      "sections" jsonb NOT NULL,
      "created_by_id" integer,
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS "question_papers_code_idx" ON "question_papers" ("code");
    CREATE INDEX IF NOT EXISTS "question_papers_student_class_idx" ON "question_papers" ("student_class");
    CREATE INDEX IF NOT EXISTS "question_papers_status_idx" ON "question_papers" ("status");

    DO $$ BEGIN
      ALTER TABLE "question_papers"
        ADD CONSTRAINT "question_papers_created_by_id_users_id_fk"
        FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    ALTER TABLE "payload_locked_documents_rels"
      ADD COLUMN IF NOT EXISTS "question_papers_id" integer;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "question_papers_id";
    DROP TABLE IF EXISTS "question_papers" CASCADE;
    DROP TYPE IF EXISTS "public"."enum_question_papers_mode";
    DROP TYPE IF EXISTS "public"."enum_question_papers_status";
  `)
}
