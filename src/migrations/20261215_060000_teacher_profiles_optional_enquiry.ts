import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

/** Allow direct/admin-enrolled teacher profiles without a teacher_enquiries record. */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "teacher_profiles" ALTER COLUMN "teacher_enquiry_id" DROP NOT NULL;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    -- Keep nullable on rollback if rows without teacher_enquiry_id exist
  `)
}
