import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "students"
      ADD COLUMN IF NOT EXISTS "full_address" varchar,
      ADD COLUMN IF NOT EXISTS "address_landmark" varchar,
      ADD COLUMN IF NOT EXISTS "pincode" varchar,
      ADD COLUMN IF NOT EXISTS "address_update_token" varchar,
      ADD COLUMN IF NOT EXISTS "address_updated_at" timestamp(3) with time zone,
      ADD COLUMN IF NOT EXISTS "address_updated_by" varchar;
    CREATE UNIQUE INDEX IF NOT EXISTS "students_address_update_token_idx"
      ON "students" USING btree ("address_update_token");

    ALTER TABLE "teaching_sessions"
      ADD COLUMN IF NOT EXISTS "student_focus" numeric,
      ADD COLUMN IF NOT EXISTS "homework_done" boolean,
      ADD COLUMN IF NOT EXISTS "behaviour_note" varchar,
      ADD COLUMN IF NOT EXISTS "skills_note" varchar;

    ALTER TABLE "teacher_allocations"
      ADD COLUMN IF NOT EXISTS "report_share_token" varchar;
    CREATE UNIQUE INDEX IF NOT EXISTS "teacher_allocations_report_share_token_idx"
      ON "teacher_allocations" USING btree ("report_share_token");

    CREATE TABLE IF NOT EXISTS "teacher_allocations_learning_targets" (
      "_order" integer NOT NULL,
      "_parent_id" integer NOT NULL,
      "id" varchar PRIMARY KEY NOT NULL,
      "title" varchar NOT NULL,
      "period" varchar DEFAULT 'monthly',
      "target_date" timestamp(3) with time zone,
      "status" varchar DEFAULT 'pending',
      "notes" varchar
    );
    DO $$ BEGIN
      ALTER TABLE "teacher_allocations_learning_targets"
        ADD CONSTRAINT "teacher_allocations_learning_targets_parent_id_fk"
        FOREIGN KEY ("_parent_id") REFERENCES "public"."teacher_allocations"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
    EXCEPTION WHEN duplicate_object THEN null; END $$;
    CREATE INDEX IF NOT EXISTS "teacher_allocations_learning_targets_order_idx"
      ON "teacher_allocations_learning_targets" USING btree ("_order");
    CREATE INDEX IF NOT EXISTS "teacher_allocations_learning_targets_parent_id_idx"
      ON "teacher_allocations_learning_targets" USING btree ("_parent_id");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP TABLE IF EXISTS "teacher_allocations_learning_targets" CASCADE;
    DROP INDEX IF EXISTS "teacher_allocations_report_share_token_idx";
    ALTER TABLE "teacher_allocations"
      DROP COLUMN IF EXISTS "report_share_token";

    ALTER TABLE "teaching_sessions"
      DROP COLUMN IF EXISTS "skills_note",
      DROP COLUMN IF EXISTS "behaviour_note",
      DROP COLUMN IF EXISTS "homework_done",
      DROP COLUMN IF EXISTS "student_focus";

    DROP INDEX IF EXISTS "students_address_update_token_idx";
    ALTER TABLE "students"
      DROP COLUMN IF EXISTS "address_updated_by",
      DROP COLUMN IF EXISTS "address_updated_at",
      DROP COLUMN IF EXISTS "address_update_token",
      DROP COLUMN IF EXISTS "pincode",
      DROP COLUMN IF EXISTS "address_landmark",
      DROP COLUMN IF EXISTS "full_address";
  `)
}
