import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "teacher_allocations"
      ADD COLUMN IF NOT EXISTS "feedback_token" varchar;
    CREATE UNIQUE INDEX IF NOT EXISTS "teacher_allocations_feedback_token_idx"
      ON "teacher_allocations" USING btree ("feedback_token");

    CREATE TABLE IF NOT EXISTS "teacher_feedbacks" (
      "id" serial PRIMARY KEY NOT NULL,
      "allocation_id" integer NOT NULL,
      "student_id" integer NOT NULL,
      "teacher_id" integer NOT NULL,
      "rating" numeric NOT NULL,
      "satisfied" boolean DEFAULT true,
      "message" varchar NOT NULL,
      "submitted_via" varchar DEFAULT 'link',
      "submitted_at" timestamp(3) with time zone NOT NULL,
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
    );
    DO $$ BEGIN
      ALTER TABLE "teacher_feedbacks"
        ADD CONSTRAINT "teacher_feedbacks_allocation_id_fk"
        FOREIGN KEY ("allocation_id") REFERENCES "public"."teacher_allocations"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
    EXCEPTION WHEN duplicate_object THEN null; END $$;
    DO $$ BEGIN
      ALTER TABLE "teacher_feedbacks"
        ADD CONSTRAINT "teacher_feedbacks_student_id_fk"
        FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
    EXCEPTION WHEN duplicate_object THEN null; END $$;
    DO $$ BEGIN
      ALTER TABLE "teacher_feedbacks"
        ADD CONSTRAINT "teacher_feedbacks_teacher_id_fk"
        FOREIGN KEY ("teacher_id") REFERENCES "public"."teacher_profiles"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
    EXCEPTION WHEN duplicate_object THEN null; END $$;
    CREATE INDEX IF NOT EXISTS "teacher_feedbacks_allocation_idx" ON "teacher_feedbacks" USING btree ("allocation_id");
    CREATE INDEX IF NOT EXISTS "teacher_feedbacks_student_idx" ON "teacher_feedbacks" USING btree ("student_id");
    CREATE INDEX IF NOT EXISTS "teacher_feedbacks_teacher_idx" ON "teacher_feedbacks" USING btree ("teacher_id");
    CREATE INDEX IF NOT EXISTS "teacher_feedbacks_created_at_idx" ON "teacher_feedbacks" USING btree ("created_at");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP TABLE IF EXISTS "teacher_feedbacks" CASCADE;
    DROP INDEX IF EXISTS "teacher_allocations_feedback_token_idx";
    ALTER TABLE "teacher_allocations" DROP COLUMN IF EXISTS "feedback_token";
  `)
}
