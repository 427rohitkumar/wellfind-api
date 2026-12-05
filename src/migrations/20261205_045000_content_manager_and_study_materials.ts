import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TYPE "public"."enum_users_role" ADD VALUE IF NOT EXISTS 'content_manager';
    ALTER TYPE "public"."enum_users_roles" ADD VALUE IF NOT EXISTS 'content_manager';

    DO $$ BEGIN
      CREATE TYPE "public"."enum_users_content_classes" AS ENUM(
        'Nursery', 'LKG', 'UKG',
        'Class 1', 'Class 2', 'Class 3', 'Class 4', 'Class 5',
        'Class 6', 'Class 7', 'Class 8', 'Class 9', 'Class 10'
      );
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    CREATE TABLE IF NOT EXISTS "users_content_classes" (
      "order" integer NOT NULL,
      "parent_id" integer NOT NULL,
      "value" "enum_users_content_classes",
      "id" serial PRIMARY KEY NOT NULL
    );

    DO $$ BEGIN
      ALTER TABLE "users_content_classes"
        ADD CONSTRAINT "users_content_classes_parent_fk"
        FOREIGN KEY ("parent_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    CREATE INDEX IF NOT EXISTS "users_content_classes_order_idx" ON "users_content_classes" USING btree ("order");
    CREATE INDEX IF NOT EXISTS "users_content_classes_parent_idx" ON "users_content_classes" USING btree ("parent_id");

    DO $$ BEGIN
      CREATE TYPE "public"."enum_study_materials_board" AS ENUM('CBSE', 'ICSE', 'Bihar Board', 'Wellfind Kids');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    DO $$ BEGIN
      CREATE TYPE "public"."enum_study_materials_student_class" AS ENUM(
        'Nursery', 'LKG', 'UKG',
        'Class 1', 'Class 2', 'Class 3', 'Class 4', 'Class 5',
        'Class 6', 'Class 7', 'Class 8', 'Class 9', 'Class 10'
      );
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    DO $$ BEGIN
      CREATE TYPE "public"."enum_study_materials_content_type" AS ENUM(
        'Chapter Notes', 'Worksheet', 'Formula Sheet', 'Revision Guide', 'Activity Pack'
      );
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    DO $$ BEGIN
      CREATE TYPE "public"."enum_study_materials_status" AS ENUM('draft', 'pending_review', 'published', 'rejected');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    CREATE TABLE IF NOT EXISTS "study_materials" (
      "id" serial PRIMARY KEY NOT NULL,
      "title" varchar NOT NULL,
      "board" "enum_study_materials_board" NOT NULL,
      "student_class" "enum_study_materials_student_class" NOT NULL,
      "subject" varchar NOT NULL,
      "chapter_number" numeric,
      "chapter_title" varchar NOT NULL,
      "content_type" "enum_study_materials_content_type" DEFAULT 'Chapter Notes' NOT NULL,
      "summary" varchar,
      "body" varchar,
      "attachment_url" varchar,
      "status" "enum_study_materials_status" DEFAULT 'draft' NOT NULL,
      "slot_key" varchar,
      "created_by_id" integer,
      "created_by_name" varchar,
      "created_by_role" varchar,
      "reviewed_by_id" integer,
      "reviewed_by_name" varchar,
      "reviewed_at" timestamp(3) with time zone,
      "rejection_reason" varchar,
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
    );

    CREATE INDEX IF NOT EXISTS "study_materials_board_idx" ON "study_materials" USING btree ("board");
    CREATE INDEX IF NOT EXISTS "study_materials_student_class_idx" ON "study_materials" USING btree ("student_class");
    CREATE INDEX IF NOT EXISTS "study_materials_subject_idx" ON "study_materials" USING btree ("subject");
    CREATE INDEX IF NOT EXISTS "study_materials_status_idx" ON "study_materials" USING btree ("status");
    CREATE INDEX IF NOT EXISTS "study_materials_slot_key_idx" ON "study_materials" USING btree ("slot_key");
    CREATE INDEX IF NOT EXISTS "study_materials_created_by_idx" ON "study_materials" USING btree ("created_by_id");

    DO $$ BEGIN
      ALTER TABLE "study_materials"
        ADD CONSTRAINT "study_materials_created_by_id_users_id_fk"
        FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    DO $$ BEGIN
      ALTER TABLE "study_materials"
        ADD CONSTRAINT "study_materials_reviewed_by_id_users_id_fk"
        FOREIGN KEY ("reviewed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    ALTER TABLE "payload_locked_documents_rels"
      ADD COLUMN IF NOT EXISTS "study_materials_id" integer;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "study_materials_id";
    DROP TABLE IF EXISTS "study_materials" CASCADE;
    DROP TYPE IF EXISTS "public"."enum_study_materials_board";
    DROP TYPE IF EXISTS "public"."enum_study_materials_student_class";
    DROP TYPE IF EXISTS "public"."enum_study_materials_content_type";
    DROP TYPE IF EXISTS "public"."enum_study_materials_status";
    DROP TABLE IF EXISTS "users_content_classes" CASCADE;
    DROP TYPE IF EXISTS "public"."enum_users_content_classes";
  `)
}
