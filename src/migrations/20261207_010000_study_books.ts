import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

/** Books: chapter order in the shared chapter list and topic order inside a chapter. */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "syllabus_chapters" ADD COLUMN IF NOT EXISTS "position" numeric;
    ALTER TABLE "study_materials" ADD COLUMN IF NOT EXISTS "topic_order" numeric;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "syllabus_chapters" DROP COLUMN IF EXISTS "position";
    ALTER TABLE "study_materials" DROP COLUMN IF EXISTS "topic_order";
  `)
}
