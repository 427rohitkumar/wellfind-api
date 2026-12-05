import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "syllabus_chapters" (
      "id" serial PRIMARY KEY NOT NULL,
      "board" varchar NOT NULL,
      "student_class" varchar NOT NULL,
      "subject" varchar NOT NULL,
      "name" varchar NOT NULL,
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
    );
    CREATE INDEX IF NOT EXISTS "syllabus_chapters_board_idx" ON "syllabus_chapters" USING btree ("board");
    CREATE INDEX IF NOT EXISTS "syllabus_chapters_student_class_idx" ON "syllabus_chapters" USING btree ("student_class");
    CREATE INDEX IF NOT EXISTS "syllabus_chapters_updated_at_idx" ON "syllabus_chapters" USING btree ("updated_at");
    CREATE INDEX IF NOT EXISTS "syllabus_chapters_created_at_idx" ON "syllabus_chapters" USING btree ("created_at");

    ALTER TABLE "students" ADD COLUMN IF NOT EXISTS "board" varchar;
    ALTER TABLE "question_papers" ADD COLUMN IF NOT EXISTS "board" varchar;
    ALTER TABLE "question_papers" ADD COLUMN IF NOT EXISTS "library_status" varchar DEFAULT 'none';
    ALTER TABLE "question_papers" ADD COLUMN IF NOT EXISTS "library_note" varchar;
    CREATE INDEX IF NOT EXISTS "question_papers_board_idx" ON "question_papers" USING btree ("board");
    CREATE INDEX IF NOT EXISTS "question_papers_library_status_idx" ON "question_papers" USING btree ("library_status");

    ALTER TABLE "question_papers_rels" ADD COLUMN IF NOT EXISTS "syllabus_chapters_id" integer;
    ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "syllabus_chapters_id" integer;
    DO $$ BEGIN
      ALTER TABLE "question_papers_rels" ADD CONSTRAINT "question_papers_rels_syllabus_chapters_fk"
        FOREIGN KEY ("syllabus_chapters_id") REFERENCES "public"."syllabus_chapters"("id") ON DELETE cascade ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN
      ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_syllabus_chapters_fk"
        FOREIGN KEY ("syllabus_chapters_id") REFERENCES "public"."syllabus_chapters"("id") ON DELETE cascade ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    CREATE INDEX IF NOT EXISTS "question_papers_rels_syllabus_chapters_id_idx" ON "question_papers_rels" USING btree ("syllabus_chapters_id");
    CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_syllabus_chapters_id_idx" ON "payload_locked_documents_rels" USING btree ("syllabus_chapters_id");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "question_papers_rels" DROP COLUMN IF EXISTS "syllabus_chapters_id";
    ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "syllabus_chapters_id";
    ALTER TABLE "students" DROP COLUMN IF EXISTS "board";
    ALTER TABLE "question_papers" DROP COLUMN IF EXISTS "board";
    ALTER TABLE "question_papers" DROP COLUMN IF EXISTS "library_status";
    ALTER TABLE "question_papers" DROP COLUMN IF EXISTS "library_note";
    DROP TABLE IF EXISTS "syllabus_chapters" CASCADE;
  `)
}
