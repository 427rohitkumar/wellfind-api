import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    DO $$ BEGIN
      CREATE TYPE "public"."enum_question_papers_test_category" AS ENUM('growth_checkup', 'academic');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    DO $$ BEGIN
      CREATE TYPE "public"."enum_question_papers_test_type" AS ENUM('weekly', 'monthly', 'unit', 'term', 'half_yearly', 'annual', 'practice', 'other');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    ALTER TABLE "question_papers" ADD COLUMN IF NOT EXISTS "test_category" "enum_question_papers_test_category" DEFAULT 'growth_checkup' NOT NULL;
    ALTER TABLE "question_papers" ADD COLUMN IF NOT EXISTS "test_type" "enum_question_papers_test_type";
    ALTER TABLE "question_papers" ADD COLUMN IF NOT EXISTS "academic_session" varchar;
    CREATE INDEX IF NOT EXISTS "question_papers_test_category_idx" ON "question_papers" USING btree ("test_category");

    CREATE TABLE IF NOT EXISTS "question_papers_rels" (
      "id" serial PRIMARY KEY NOT NULL,
      "order" integer,
      "parent_id" integer NOT NULL,
      "path" varchar NOT NULL,
      "users_id" integer
    );

    DO $$ BEGIN
      ALTER TABLE "question_papers_rels" ADD CONSTRAINT "question_papers_rels_parent_fk"
        FOREIGN KEY ("parent_id") REFERENCES "public"."question_papers"("id") ON DELETE cascade ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    DO $$ BEGIN
      ALTER TABLE "question_papers_rels" ADD CONSTRAINT "question_papers_rels_users_fk"
        FOREIGN KEY ("users_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    CREATE INDEX IF NOT EXISTS "question_papers_rels_order_idx" ON "question_papers_rels" USING btree ("order");
    CREATE INDEX IF NOT EXISTS "question_papers_rels_parent_idx" ON "question_papers_rels" USING btree ("parent_id");
    CREATE INDEX IF NOT EXISTS "question_papers_rels_path_idx" ON "question_papers_rels" USING btree ("path");
    CREATE INDEX IF NOT EXISTS "question_papers_rels_users_id_idx" ON "question_papers_rels" USING btree ("users_id");

    ALTER TABLE "allocation_work" ADD COLUMN IF NOT EXISTS "question_paper_id" integer;
    DO $$ BEGIN
      ALTER TABLE "allocation_work" ADD CONSTRAINT "allocation_work_question_paper_id_question_papers_id_fk"
        FOREIGN KEY ("question_paper_id") REFERENCES "public"."question_papers"("id") ON DELETE set null ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    CREATE INDEX IF NOT EXISTS "allocation_work_question_paper_idx" ON "allocation_work" USING btree ("question_paper_id");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "allocation_work" DROP COLUMN IF EXISTS "question_paper_id";
    DROP TABLE IF EXISTS "question_papers_rels" CASCADE;
    ALTER TABLE "question_papers" DROP COLUMN IF EXISTS "test_category";
    ALTER TABLE "question_papers" DROP COLUMN IF EXISTS "test_type";
    ALTER TABLE "question_papers" DROP COLUMN IF EXISTS "academic_session";
    DROP TYPE IF EXISTS "public"."enum_question_papers_test_category";
    DROP TYPE IF EXISTS "public"."enum_question_papers_test_type";
  `)
}
