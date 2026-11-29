import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "enquiry_tests"
      ADD COLUMN IF NOT EXISTS "payment_payment_token" varchar,
      ADD COLUMN IF NOT EXISTS "payment_razorpay_order_id" varchar;
    CREATE UNIQUE INDEX IF NOT EXISTS "enquiry_tests_payment_payment_token_idx"
      ON "enquiry_tests" USING btree ("payment_payment_token");
    CREATE INDEX IF NOT EXISTS "enquiry_tests_payment_razorpay_order_id_idx"
      ON "enquiry_tests" USING btree ("payment_razorpay_order_id");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP INDEX IF EXISTS "enquiry_tests_payment_razorpay_order_id_idx";
    DROP INDEX IF EXISTS "enquiry_tests_payment_payment_token_idx";
    ALTER TABLE "enquiry_tests"
      DROP COLUMN IF EXISTS "payment_razorpay_order_id",
      DROP COLUMN IF EXISTS "payment_payment_token";
  `)
}
