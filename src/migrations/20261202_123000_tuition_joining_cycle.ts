import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  ALTER TYPE "public"."enum_financial_settings_proration_policy" ADD VALUE IF NOT EXISTS 'anniversary_date';
  ALTER TYPE "public"."enum_financial_settings_proration_policy" ADD VALUE IF NOT EXISTS 'calendar_full_carryforward';

  ALTER TABLE "teacher_allocations"
    ADD COLUMN IF NOT EXISTS "joining_confirmed_by_teacher" boolean DEFAULT false,
    ADD COLUMN IF NOT EXISTS "joining_confirmed_at" timestamp(3) with time zone,
    ADD COLUMN IF NOT EXISTS "joining_set_by_id" integer,
    ADD COLUMN IF NOT EXISTS "joining_notes" varchar;

  DO $$ BEGIN
    ALTER TABLE "teacher_allocations"
      ADD CONSTRAINT "teacher_allocations_joining_set_by_id_users_id_fk"
      FOREIGN KEY ("joining_set_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null;
  END $$;

  CREATE INDEX IF NOT EXISTS "teacher_allocations_joining_set_by_idx" ON "teacher_allocations" USING btree ("joining_set_by_id");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "teacher_allocations" DROP CONSTRAINT IF EXISTS "teacher_allocations_joining_set_by_id_users_id_fk";
  DROP INDEX IF EXISTS "teacher_allocations_joining_set_by_idx";
  ALTER TABLE "teacher_allocations"
    DROP COLUMN IF EXISTS "joining_confirmed_by_teacher",
    DROP COLUMN IF EXISTS "joining_confirmed_at",
    DROP COLUMN IF EXISTS "joining_set_by_id",
    DROP COLUMN IF EXISTS "joining_notes";
  `)
}
