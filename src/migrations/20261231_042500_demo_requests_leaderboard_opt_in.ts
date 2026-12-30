import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "demo_requests"
      ADD COLUMN IF NOT EXISTS "leaderboard_opt_in" boolean DEFAULT false;

    CREATE INDEX IF NOT EXISTS "demo_requests_leaderboard_opt_in_idx"
      ON "demo_requests" ("leaderboard_opt_in");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP INDEX IF EXISTS "demo_requests_leaderboard_opt_in_idx";

    ALTER TABLE "demo_requests"
      DROP COLUMN IF EXISTS "leaderboard_opt_in";
  `)
}
