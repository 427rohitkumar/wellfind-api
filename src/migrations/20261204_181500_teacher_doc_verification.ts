import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    DO $$ BEGIN
      CREATE TYPE "public"."enum_teacher_documents_verification_status" AS ENUM('pending', 'approved', 'rejected');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    ALTER TABLE "teacher_documents"
      ADD COLUMN IF NOT EXISTS "verification_status" "enum_teacher_documents_verification_status" DEFAULT 'pending',
      ADD COLUMN IF NOT EXISTS "rejection_reason" varchar,
      ADD COLUMN IF NOT EXISTS "verified_by_id" integer,
      ADD COLUMN IF NOT EXISTS "verified_at" timestamp(3) with time zone;

    CREATE INDEX IF NOT EXISTS "teacher_documents_verification_status_idx" ON "teacher_documents" ("verification_status");

    DO $$ BEGIN
      ALTER TABLE "teacher_documents"
        ADD CONSTRAINT "teacher_documents_verified_by_id_users_id_fk"
        FOREIGN KEY ("verified_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "teacher_documents"
      DROP CONSTRAINT IF EXISTS "teacher_documents_verified_by_id_users_id_fk",
      DROP COLUMN IF EXISTS "verification_status",
      DROP COLUMN IF EXISTS "rejection_reason",
      DROP COLUMN IF EXISTS "verified_by_id",
      DROP COLUMN IF EXISTS "verified_at";
    DROP TYPE IF EXISTS "public"."enum_teacher_documents_verification_status";
  `)
}
