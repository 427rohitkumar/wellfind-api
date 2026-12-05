import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "question_papers" ADD COLUMN IF NOT EXISTS "subject" varchar;
    ALTER TABLE "question_papers" ADD COLUMN IF NOT EXISTS "topic" varchar;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "question_papers" DROP COLUMN IF EXISTS "subject";
    ALTER TABLE "question_papers" DROP COLUMN IF EXISTS "topic";
  `)
}
