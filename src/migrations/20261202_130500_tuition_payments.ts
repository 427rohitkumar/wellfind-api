import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  DO $$ BEGIN CREATE TYPE "public"."enum_payments_collection_channel" AS ENUM('razorpay_link', 'cash', 'direct_qr', 'other'); EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN CREATE TYPE "public"."enum_payments_collected_by_role" AS ENUM('admin', 'teacher', 'parent_direct', 'system'); EXCEPTION WHEN duplicate_object THEN null; END $$;

  ALTER TABLE "payments"
    ADD COLUMN IF NOT EXISTS "payment_token" varchar,
    ADD COLUMN IF NOT EXISTS "billing_month" varchar,
    ADD COLUMN IF NOT EXISTS "collection_channel" "public"."enum_payments_collection_channel",
    ADD COLUMN IF NOT EXISTS "collected_by_role" "public"."enum_payments_collected_by_role",
    ADD COLUMN IF NOT EXISTS "collected_by_name" varchar,
    ADD COLUMN IF NOT EXISTS "reference_number" varchar,
    ADD COLUMN IF NOT EXISTS "verified_by_id" integer,
    ADD COLUMN IF NOT EXISTS "verified_at" timestamp(3) with time zone,
    ADD COLUMN IF NOT EXISTS "notes" varchar;

  DO $$ BEGIN
    ALTER TABLE "payments"
      ADD CONSTRAINT "payments_verified_by_id_users_id_fk"
      FOREIGN KEY ("verified_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null;
  END $$;

  CREATE UNIQUE INDEX IF NOT EXISTS "payments_payment_token_idx" ON "payments" USING btree ("payment_token");
  CREATE INDEX IF NOT EXISTS "payments_billing_month_idx" ON "payments" USING btree ("billing_month");
  CREATE INDEX IF NOT EXISTS "payments_collection_channel_idx" ON "payments" USING btree ("collection_channel");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "payments" DROP CONSTRAINT IF EXISTS "payments_verified_by_id_users_id_fk";
  DROP INDEX IF EXISTS "payments_payment_token_idx";
  DROP INDEX IF EXISTS "payments_billing_month_idx";
  DROP INDEX IF EXISTS "payments_collection_channel_idx";
  ALTER TABLE "payments"
    DROP COLUMN IF EXISTS "payment_token",
    DROP COLUMN IF EXISTS "billing_month",
    DROP COLUMN IF EXISTS "collection_channel",
    DROP COLUMN IF EXISTS "collected_by_role",
    DROP COLUMN IF EXISTS "collected_by_name",
    DROP COLUMN IF EXISTS "reference_number",
    DROP COLUMN IF EXISTS "verified_by_id",
    DROP COLUMN IF EXISTS "verified_at",
    DROP COLUMN IF EXISTS "notes";
  `)
}
