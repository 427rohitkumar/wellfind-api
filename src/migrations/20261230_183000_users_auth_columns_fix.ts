import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    DO $$ BEGIN
      CREATE TYPE "public"."enum_users_auth_provider" AS ENUM('phone', 'email', 'google');
    EXCEPTION
      WHEN duplicate_object THEN null;
    END $$;

    ALTER TABLE "users"
      ADD COLUMN IF NOT EXISTS "mpin_hash" varchar,
      ADD COLUMN IF NOT EXISTS "google_id" varchar,
      ADD COLUMN IF NOT EXISTS "auth_provider" "enum_users_auth_provider",
      ADD COLUMN IF NOT EXISTS "otp_hash" varchar,
      ADD COLUMN IF NOT EXISTS "otp_expires_at" timestamp(3) with time zone,
      ADD COLUMN IF NOT EXISTS "otp_attempts" numeric DEFAULT 0,
      ADD COLUMN IF NOT EXISTS "otp_last_sent_at" timestamp(3) with time zone,
      ADD COLUMN IF NOT EXISTS "reset_auth_token" varchar,
      ADD COLUMN IF NOT EXISTS "reset_auth_expires_at" timestamp(3) with time zone,
      ADD COLUMN IF NOT EXISTS "reset_auth_used" boolean DEFAULT false;

    CREATE INDEX IF NOT EXISTS "users_google_id_idx" ON "users" ("google_id");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP INDEX IF EXISTS "users_google_id_idx";
    ALTER TABLE "users"
      DROP COLUMN IF EXISTS "mpin_hash",
      DROP COLUMN IF EXISTS "google_id",
      DROP COLUMN IF EXISTS "auth_provider",
      DROP COLUMN IF EXISTS "otp_hash",
      DROP COLUMN IF EXISTS "otp_expires_at",
      DROP COLUMN IF EXISTS "otp_attempts",
      DROP COLUMN IF EXISTS "otp_last_sent_at",
      DROP COLUMN IF EXISTS "reset_auth_token",
      DROP COLUMN IF EXISTS "reset_auth_expires_at",
      DROP COLUMN IF EXISTS "reset_auth_used";
    DROP TYPE IF EXISTS "public"."enum_users_auth_provider";
  `)
}
