import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

/** Verified student course ratings & reviews table + review_token on course_enrollments. */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "course_enrollments" ADD COLUMN IF NOT EXISTS "review_token" varchar;
    CREATE UNIQUE INDEX IF NOT EXISTS "course_enrollments_review_token_idx" ON "course_enrollments" ("review_token");

    DO $$ BEGIN
      CREATE TYPE "public"."enum_course_reviews_verified_via" AS ENUM('course_page', 'review_link');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    DO $$ BEGIN
      CREATE TYPE "public"."enum_course_reviews_status" AS ENUM('published', 'hidden');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    CREATE TABLE IF NOT EXISTS "course_reviews" (
      "id" serial PRIMARY KEY NOT NULL,
      "course_id" integer NOT NULL,
      "enrollment_id" integer NOT NULL,
      "student_name" varchar NOT NULL,
      "rating" numeric NOT NULL,
      "comment" varchar NOT NULL,
      "verified_via" "enum_course_reviews_verified_via" DEFAULT 'course_page',
      "status" "enum_course_reviews_status" DEFAULT 'published',
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
    );

    CREATE INDEX IF NOT EXISTS "course_reviews_course_idx" ON "course_reviews" ("course_id");
    CREATE UNIQUE INDEX IF NOT EXISTS "course_reviews_enrollment_idx" ON "course_reviews" ("enrollment_id");
    CREATE INDEX IF NOT EXISTS "course_reviews_status_idx" ON "course_reviews" ("status");

    DO $$ BEGIN
      ALTER TABLE "course_reviews" ADD CONSTRAINT "course_reviews_course_fk" FOREIGN KEY ("course_id") REFERENCES "public"."skill_courses"("id") ON DELETE cascade ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    DO $$ BEGIN
      ALTER TABLE "course_reviews" ADD CONSTRAINT "course_reviews_enrollment_fk" FOREIGN KEY ("enrollment_id") REFERENCES "public"."course_enrollments"("id") ON DELETE cascade ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP TABLE IF EXISTS "course_reviews" CASCADE;
    DROP TYPE IF EXISTS "public"."enum_course_reviews_verified_via";
    DROP TYPE IF EXISTS "public"."enum_course_reviews_status";
    DROP INDEX IF EXISTS "course_enrollments_review_token_idx";
    ALTER TABLE "course_enrollments" DROP COLUMN IF EXISTS "review_token";
  `)
}
