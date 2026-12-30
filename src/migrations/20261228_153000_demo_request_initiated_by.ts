import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    DO $$ BEGIN
      CREATE TYPE "public"."enum_demo_requests_initiated_by" AS ENUM('parent', 'teacher');
    EXCEPTION
      WHEN duplicate_object THEN null;
    END $$;

    ALTER TABLE "demo_requests"
      ADD COLUMN IF NOT EXISTS "initiated_by" "enum_demo_requests_initiated_by" DEFAULT 'parent' NOT NULL;

    CREATE INDEX IF NOT EXISTS "demo_requests_initiated_by_idx"
      ON "demo_requests" ("initiated_by");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP INDEX IF EXISTS "demo_requests_initiated_by_idx";
    ALTER TABLE "demo_requests" DROP COLUMN IF EXISTS "initiated_by";
    DROP TYPE IF EXISTS "public"."enum_demo_requests_initiated_by";
  `)
}
