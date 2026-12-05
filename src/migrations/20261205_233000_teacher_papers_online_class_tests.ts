import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TYPE "public"."enum_question_papers_status" ADD VALUE IF NOT EXISTS 'pending_review' BEFORE 'published';
    ALTER TYPE "public"."enum_question_papers_status" ADD VALUE IF NOT EXISTS 'rejected' BEFORE 'archived';

    ALTER TABLE "question_papers" ADD COLUMN IF NOT EXISTS "owner_teacher_id" integer;
    ALTER TABLE "question_papers" ADD COLUMN IF NOT EXISTS "review_note" varchar;
    ALTER TABLE "question_papers" ADD COLUMN IF NOT EXISTS "reviewed_by_id" integer;
    ALTER TABLE "question_papers" ADD COLUMN IF NOT EXISTS "reviewed_at" timestamp(3) with time zone;
    ALTER TABLE "allocation_work" ADD COLUMN IF NOT EXISTS "online_token" varchar;
    ALTER TABLE "allocation_work" ADD COLUMN IF NOT EXISTS "online_pin" varchar;
    ALTER TABLE "allocation_work" ADD COLUMN IF NOT EXISTS "scheduled_at" timestamp(3) with time zone;
    ALTER TABLE "allocation_work" ADD COLUMN IF NOT EXISTS "online_started_at" timestamp(3) with time zone;
    ALTER TABLE "allocation_work" ADD COLUMN IF NOT EXISTS "answers" jsonb;
    ALTER TABLE "allocation_work" ADD COLUMN IF NOT EXISTS "objective_score" numeric;
    ALTER TABLE "allocation_work" ADD COLUMN IF NOT EXISTS "subjective_marks" jsonb;

    DO $$ BEGIN
      ALTER TABLE "question_papers" ADD CONSTRAINT "question_papers_owner_teacher_id_users_id_fk"
        FOREIGN KEY ("owner_teacher_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN
      ALTER TABLE "question_papers" ADD CONSTRAINT "question_papers_reviewed_by_id_users_id_fk"
        FOREIGN KEY ("reviewed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    CREATE INDEX IF NOT EXISTS "question_papers_owner_teacher_idx" ON "question_papers" USING btree ("owner_teacher_id");
    CREATE INDEX IF NOT EXISTS "question_papers_reviewed_by_idx" ON "question_papers" USING btree ("reviewed_by_id");
    CREATE UNIQUE INDEX IF NOT EXISTS "allocation_work_online_token_idx" ON "allocation_work" USING btree ("online_token");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  // The two added status values stay: PostgreSQL cannot remove a value from an enum.
  await db.execute(sql`
    ALTER TABLE "question_papers" DROP COLUMN IF EXISTS "owner_teacher_id";
    ALTER TABLE "question_papers" DROP COLUMN IF EXISTS "review_note";
    ALTER TABLE "question_papers" DROP COLUMN IF EXISTS "reviewed_by_id";
    ALTER TABLE "question_papers" DROP COLUMN IF EXISTS "reviewed_at";
    ALTER TABLE "allocation_work" DROP COLUMN IF EXISTS "online_token";
    ALTER TABLE "allocation_work" DROP COLUMN IF EXISTS "online_pin";
    ALTER TABLE "allocation_work" DROP COLUMN IF EXISTS "scheduled_at";
    ALTER TABLE "allocation_work" DROP COLUMN IF EXISTS "online_started_at";
    ALTER TABLE "allocation_work" DROP COLUMN IF EXISTS "answers";
    ALTER TABLE "allocation_work" DROP COLUMN IF EXISTS "objective_score";
    ALTER TABLE "allocation_work" DROP COLUMN IF EXISTS "subjective_marks";
  `)
}
