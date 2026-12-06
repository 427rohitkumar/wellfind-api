import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    DO $$ BEGIN
      CREATE TYPE "public"."enum_study_materials_access" AS ENUM('public', 'private');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    ALTER TABLE "study_materials" ADD COLUMN IF NOT EXISTS "access" "enum_study_materials_access" DEFAULT 'public' NOT NULL;
    ALTER TABLE "study_materials" ADD COLUMN IF NOT EXISTS "intro" varchar;
    ALTER TABLE "study_materials" ADD COLUMN IF NOT EXISTS "learn_points" jsonb;
    ALTER TABLE "study_materials" ADD COLUMN IF NOT EXISTS "key_points" jsonb;
    ALTER TABLE "study_materials" ADD COLUMN IF NOT EXISTS "questions" jsonb;
    ALTER TABLE "study_materials" ADD COLUMN IF NOT EXISTS "url_slug" varchar;
    ALTER TABLE "study_materials" ADD COLUMN IF NOT EXISTS "published_path" varchar;
    ALTER TABLE "study_materials" ADD COLUMN IF NOT EXISTS "meta_title" varchar;
    ALTER TABLE "study_materials" ADD COLUMN IF NOT EXISTS "meta_description" varchar;
    ALTER TABLE "study_materials" ADD COLUMN IF NOT EXISTS "focus_keyword" varchar;
    ALTER TABLE "study_materials" ADD COLUMN IF NOT EXISTS "share_image" varchar;
    ALTER TABLE "study_materials" ADD COLUMN IF NOT EXISTS "reading_minutes" numeric;
    ALTER TABLE "study_materials" ADD COLUMN IF NOT EXISTS "content_updated_at" timestamp(3) with time zone;

    CREATE INDEX IF NOT EXISTS "study_materials_access_idx" ON "study_materials" USING btree ("access");
    CREATE INDEX IF NOT EXISTS "study_materials_url_slug_idx" ON "study_materials" USING btree ("url_slug");
    CREATE UNIQUE INDEX IF NOT EXISTS "study_materials_published_path_idx" ON "study_materials" USING btree ("published_path");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "study_materials" DROP COLUMN IF EXISTS "access";
    ALTER TABLE "study_materials" DROP COLUMN IF EXISTS "intro";
    ALTER TABLE "study_materials" DROP COLUMN IF EXISTS "learn_points";
    ALTER TABLE "study_materials" DROP COLUMN IF EXISTS "key_points";
    ALTER TABLE "study_materials" DROP COLUMN IF EXISTS "questions";
    ALTER TABLE "study_materials" DROP COLUMN IF EXISTS "url_slug";
    ALTER TABLE "study_materials" DROP COLUMN IF EXISTS "published_path";
    ALTER TABLE "study_materials" DROP COLUMN IF EXISTS "meta_title";
    ALTER TABLE "study_materials" DROP COLUMN IF EXISTS "meta_description";
    ALTER TABLE "study_materials" DROP COLUMN IF EXISTS "focus_keyword";
    ALTER TABLE "study_materials" DROP COLUMN IF EXISTS "share_image";
    ALTER TABLE "study_materials" DROP COLUMN IF EXISTS "reading_minutes";
    ALTER TABLE "study_materials" DROP COLUMN IF EXISTS "content_updated_at";
    DROP TYPE IF EXISTS "public"."enum_study_materials_access";
  `)
}
