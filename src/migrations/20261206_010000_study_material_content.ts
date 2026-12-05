import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TYPE "public"."enum_study_materials_content_type" ADD VALUE IF NOT EXISTS 'Video Lesson';

    DO $$ BEGIN
      CREATE TYPE "public"."enum_study_materials_track" AS ENUM('school', 'course');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    ALTER TABLE "study_materials" ADD COLUMN IF NOT EXISTS "track" "enum_study_materials_track" DEFAULT 'school' NOT NULL;
    ALTER TABLE "study_materials" ADD COLUMN IF NOT EXISTS "chapter_id" integer;
    ALTER TABLE "study_materials" ADD COLUMN IF NOT EXISTS "course_category" varchar;
    ALTER TABLE "study_materials" ADD COLUMN IF NOT EXISTS "course_name" varchar;
    ALTER TABLE "study_materials" ADD COLUMN IF NOT EXISTS "videos" jsonb;
    ALTER TABLE "study_materials" ADD COLUMN IF NOT EXISTS "published_slot" varchar;

    ALTER TABLE "study_materials" ALTER COLUMN "board" DROP NOT NULL;
    ALTER TABLE "study_materials" ALTER COLUMN "student_class" DROP NOT NULL;
    ALTER TABLE "study_materials" ALTER COLUMN "subject" DROP NOT NULL;

    -- Already published notes keep their slot; of any repeats only the latest takes it.
    UPDATE "study_materials" SET "published_slot" = "slot_key"
    WHERE "id" IN (
      SELECT DISTINCT ON ("slot_key") "id" FROM "study_materials"
      WHERE "status" = 'published' AND "slot_key" IS NOT NULL
      ORDER BY "slot_key", "updated_at" DESC
    ) AND "published_slot" IS NULL;

    CREATE INDEX IF NOT EXISTS "study_materials_track_idx" ON "study_materials" USING btree ("track");
    CREATE INDEX IF NOT EXISTS "study_materials_chapter_idx" ON "study_materials" USING btree ("chapter_id");
    CREATE INDEX IF NOT EXISTS "study_materials_course_category_idx" ON "study_materials" USING btree ("course_category");
    CREATE INDEX IF NOT EXISTS "study_materials_course_name_idx" ON "study_materials" USING btree ("course_name");
    CREATE UNIQUE INDEX IF NOT EXISTS "study_materials_published_slot_idx" ON "study_materials" USING btree ("published_slot");

    DO $$ BEGIN
      ALTER TABLE "study_materials"
        ADD CONSTRAINT "study_materials_chapter_id_syllabus_chapters_id_fk"
        FOREIGN KEY ("chapter_id") REFERENCES "public"."syllabus_chapters"("id") ON DELETE set null ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  `)
}

/** The added content type value stays: Postgres cannot drop one value of an enum. */
export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DELETE FROM "study_materials" WHERE "track" = 'course';
    ALTER TABLE "study_materials" ALTER COLUMN "board" SET NOT NULL;
    ALTER TABLE "study_materials" ALTER COLUMN "student_class" SET NOT NULL;
    ALTER TABLE "study_materials" ALTER COLUMN "subject" SET NOT NULL;
    ALTER TABLE "study_materials" DROP COLUMN IF EXISTS "track";
    ALTER TABLE "study_materials" DROP COLUMN IF EXISTS "chapter_id";
    ALTER TABLE "study_materials" DROP COLUMN IF EXISTS "course_category";
    ALTER TABLE "study_materials" DROP COLUMN IF EXISTS "course_name";
    ALTER TABLE "study_materials" DROP COLUMN IF EXISTS "videos";
    ALTER TABLE "study_materials" DROP COLUMN IF EXISTS "published_slot";
    DROP TYPE IF EXISTS "public"."enum_study_materials_track";
  `)
}
