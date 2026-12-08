import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

/** One row per book (board + class + subject) to keep its cover picture and description. */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "study_books" (
      "id" serial PRIMARY KEY NOT NULL,
      "board" varchar NOT NULL,
      "student_class" varchar NOT NULL,
      "subject" varchar NOT NULL,
      "thumbnail" varchar,
      "description" varchar,
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
    );
    ALTER TABLE "study_books" ADD COLUMN IF NOT EXISTS "description" varchar;
    CREATE INDEX IF NOT EXISTS "study_books_board_idx" ON "study_books" USING btree ("board");
    CREATE INDEX IF NOT EXISTS "study_books_student_class_idx" ON "study_books" USING btree ("student_class");
    CREATE INDEX IF NOT EXISTS "study_books_updated_at_idx" ON "study_books" USING btree ("updated_at");
    CREATE INDEX IF NOT EXISTS "study_books_created_at_idx" ON "study_books" USING btree ("created_at");

    ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "study_books_id" integer;
    DO $$ BEGIN
      ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_study_books_fk"
        FOREIGN KEY ("study_books_id") REFERENCES "public"."study_books"("id") ON DELETE cascade ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_study_books_id_idx" ON "payload_locked_documents_rels" USING btree ("study_books_id");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "study_books_id";
    DROP TABLE IF EXISTS "study_books" CASCADE;
  `)
}
