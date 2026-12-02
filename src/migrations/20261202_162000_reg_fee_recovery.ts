import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  DO $$ BEGIN CREATE TYPE "public"."enum_teacher_enquiries_registration_fee_recovery_mode" AS ENUM('none', 'deduct_from_first_payout', 'separate_payment'); EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN CREATE TYPE "public"."enum_teacher_profiles_registration_fee_recovery_mode" AS ENUM('none', 'deduct_from_first_payout', 'separate_payment'); EXCEPTION WHEN duplicate_object THEN null; END $$;

  ALTER TABLE "teacher_enquiries"
    ADD COLUMN IF NOT EXISTS "registration_fee_recovery_mode" "public"."enum_teacher_enquiries_registration_fee_recovery_mode" DEFAULT 'none',
    ADD COLUMN IF NOT EXISTS "registration_fee_deducted_amount" numeric DEFAULT 0,
    ADD COLUMN IF NOT EXISTS "registration_fee_deducted_at" timestamp(3) with time zone,
    ADD COLUMN IF NOT EXISTS "registration_fee_deducted_from_payout_id" numeric;

  ALTER TABLE "teacher_profiles"
    ADD COLUMN IF NOT EXISTS "registration_fee_recovery_mode" "public"."enum_teacher_profiles_registration_fee_recovery_mode" DEFAULT 'none',
    ADD COLUMN IF NOT EXISTS "registration_fee_deducted_amount" numeric DEFAULT 0,
    ADD COLUMN IF NOT EXISTS "registration_fee_deducted_at" timestamp(3) with time zone,
    ADD COLUMN IF NOT EXISTS "registration_fee_deducted_from_payout_id" numeric;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "teacher_enquiries"
    DROP COLUMN IF EXISTS "registration_fee_recovery_mode",
    DROP COLUMN IF EXISTS "registration_fee_deducted_amount",
    DROP COLUMN IF EXISTS "registration_fee_deducted_at",
    DROP COLUMN IF EXISTS "registration_fee_deducted_from_payout_id";
  ALTER TABLE "teacher_profiles"
    DROP COLUMN IF EXISTS "registration_fee_recovery_mode",
    DROP COLUMN IF EXISTS "registration_fee_deducted_amount",
    DROP COLUMN IF EXISTS "registration_fee_deducted_at",
    DROP COLUMN IF EXISTS "registration_fee_deducted_from_payout_id";
  `)
}
