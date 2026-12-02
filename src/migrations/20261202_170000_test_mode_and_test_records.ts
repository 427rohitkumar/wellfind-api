import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "teacher_enquiries"
    ADD COLUMN IF NOT EXISTS "is_test_record" boolean DEFAULT false,
    ADD COLUMN IF NOT EXISTS "registration_fee_is_test_mode_payment" boolean DEFAULT false;

  ALTER TABLE "teacher_profiles"
    ADD COLUMN IF NOT EXISTS "is_test_record" boolean DEFAULT false,
    ADD COLUMN IF NOT EXISTS "registration_fee_is_test_mode_payment" boolean DEFAULT false;

  ALTER TABLE "student_enquiries"
    ADD COLUMN IF NOT EXISTS "is_test_record" boolean DEFAULT false;

  ALTER TABLE "students"
    ADD COLUMN IF NOT EXISTS "is_test_record" boolean DEFAULT false;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "teacher_enquiries"
    DROP COLUMN IF EXISTS "is_test_record",
    DROP COLUMN IF EXISTS "registration_fee_is_test_mode_payment";
  ALTER TABLE "teacher_profiles"
    DROP COLUMN IF EXISTS "is_test_record",
    DROP COLUMN IF EXISTS "registration_fee_is_test_mode_payment";
  ALTER TABLE "student_enquiries"
    DROP COLUMN IF EXISTS "is_test_record";
  ALTER TABLE "students"
    DROP COLUMN IF EXISTS "is_test_record";
  `)
}
