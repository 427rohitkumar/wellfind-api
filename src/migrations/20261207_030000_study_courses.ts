import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

/** One row per online course collection, to keep its category, description and cover picture. */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "study_courses" (
      "id" serial PRIMARY KEY NOT NULL,
      "course_category" varchar NOT NULL,
      "course_name" varchar NOT NULL,
      "thumbnail" varchar,
      "description" varchar,
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
    );
    CREATE INDEX IF NOT EXISTS "study_courses_course_category_idx" ON "study_courses" USING btree ("course_category");
    CREATE INDEX IF NOT EXISTS "study_courses_updated_at_idx" ON "study_courses" USING btree ("updated_at");
    CREATE INDEX IF NOT EXISTS "study_courses_created_at_idx" ON "study_courses" USING btree ("created_at");

    ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "study_courses_id" integer;
    DO $$ BEGIN
      ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_study_courses_fk"
        FOREIGN KEY ("study_courses_id") REFERENCES "public"."study_courses"("id") ON DELETE cascade ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_study_courses_id_idx" ON "payload_locked_documents_rels" USING btree ("study_courses_id");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "study_courses_id";
    DROP TABLE IF EXISTS "study_courses" CASCADE;
  `)
}
