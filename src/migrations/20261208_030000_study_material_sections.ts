import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

/** Adds slide-by-slide sections JSON column to study_materials. */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "study_materials" ADD COLUMN IF NOT EXISTS "sections" jsonb;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "study_materials" DROP COLUMN IF EXISTS "sections";
  `)
}
