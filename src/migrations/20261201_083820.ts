import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  DO $$ BEGIN CREATE TYPE "public"."enum_enquiry_tests_tester_payout_status" AS ENUM('pending', 'approved', 'paid', 'cancelled'); EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN CREATE TYPE "public"."enum_teacher_payouts_status" AS ENUM('pending', 'approved', 'processing', 'paid', 'failed', 'cancelled'); EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN CREATE TYPE "public"."enum_teacher_allocations_collection_mode" AS ENUM('platform', 'direct_to_teacher', 'hybrid'); EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN CREATE TYPE "public"."enum_financial_accounts_account_type" AS ENUM('asset', 'liability', 'revenue', 'expense'); EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN CREATE TYPE "public"."enum_financial_accounts_sub_type" AS ENUM('cash', 'bank', 'clearing', 'receivable', 'payable', 'revenue', 'expense'); EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN CREATE TYPE "public"."enum_financial_agreements_collection_mode" AS ENUM('platform', 'direct_to_teacher', 'hybrid'); EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN CREATE TYPE "public"."enum_monthly_commission_records_collection_mode" AS ENUM('platform', 'direct_to_teacher', 'hybrid'); EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN CREATE TYPE "public"."enum_monthly_commission_records_tuition_collection_status" AS ENUM('pending', 'partial', 'collected', 'direct_to_teacher', 'waived', 'cancelled'); EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN CREATE TYPE "public"."enum_monthly_commission_records_commission_status" AS ENUM('accrued', 'collected', 'receivable', 'waived', 'reversed'); EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN CREATE TYPE "public"."enum_monthly_commission_records_payout_status" AS ENUM('pending', 'approved', 'processing', 'paid', 'failed', 'cancelled'); EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN CREATE TYPE "public"."enum_business_expenses_payment_method" AS ENUM('upi', 'bank_transfer', 'card', 'cash', 'razorpay', 'other'); EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN CREATE TYPE "public"."enum_business_expenses_recurrence_frequency" AS ENUM('one_time', 'monthly', 'quarterly', 'annual'); EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN CREATE TYPE "public"."enum_business_expenses_payment_status" AS ENUM('pending', 'approved', 'paid', 'overdue', 'cancelled'); EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN CREATE TYPE "public"."enum_financial_transactions_transaction_type" AS ENUM('tuition_collection', 'teacher_commission', 'physical_assessment_collection', 'online_assessment_collection', 'teacher_registration_fee', 'course_revenue', 'advertising_revenue', 'other_income', 'teacher_payout', 'tester_payout', 'marketing_expense', 'server_expense', 'application_expense', 'operational_expense', 'other_expense', 'refund', 'reversal', 'payment_failure', 'receivable', 'payable', 'adjustment'); EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN CREATE TYPE "public"."enum_financial_transactions_financial_category" AS ENUM('revenue', 'direct_cost', 'operating_expense', 'asset_movement', 'liability_movement', 'adjustment'); EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN CREATE TYPE "public"."enum_financial_transactions_source_module" AS ENUM('allocations', 'payouts', 'assessments', 'registration', 'expenses', 'manual', 'courses', 'advertising'); EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN CREATE TYPE "public"."enum_financial_transactions_collection_mode" AS ENUM('platform', 'direct_to_teacher', 'hybrid'); EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN CREATE TYPE "public"."enum_financial_transactions_payment_status" AS ENUM('pending', 'settled', 'failed', 'refunded', 'reversed', 'cancelled'); EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN CREATE TYPE "public"."enum_financial_settings_default_reporting_period" AS ENUM('today', 'yesterday', 'last_7_days', 'last_30_days', 'this_month', 'last_month', 'this_quarter', 'this_year'); EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN CREATE TYPE "public"."enum_financial_settings_payment_collection_mode" AS ENUM('platform', 'direct_to_teacher', 'hybrid'); EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN CREATE TYPE "public"."enum_financial_settings_revenue_recognition_policy" AS ENUM('accrual_on_active', 'cash_on_collection'); EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN CREATE TYPE "public"."enum_financial_settings_proration_policy" AS ENUM('calendar_days', 'exact_30_days', 'no_proration'); EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN CREATE TYPE "public"."enum_financial_settings_payout_config_default_payout_method" AS ENUM('upi', 'bank_transfer', 'razorpay'); EXCEPTION WHEN duplicate_object THEN null; END $$;

  ALTER TYPE "public"."enum_enquiry_tests_payment_status" ADD VALUE IF NOT EXISTS 'failed';
  ALTER TYPE "public"."enum_enquiry_tests_payment_status" ADD VALUE IF NOT EXISTS 'refunded';
  ALTER TYPE "public"."enum_teacher_allocations_status" ADD VALUE IF NOT EXISTS 'paused' BEFORE 'completed';
  ALTER TYPE "public"."enum_payments_category" ADD VALUE IF NOT EXISTS 'enquiry_test' BEFORE 'other';

  CREATE TABLE IF NOT EXISTS "financial_accounts" (
    "id" serial PRIMARY KEY NOT NULL,
    "code" varchar NOT NULL,
    "name" varchar NOT NULL,
    "account_type" "enum_financial_accounts_account_type" NOT NULL,
    "sub_type" "enum_financial_accounts_sub_type" NOT NULL,
    "opening_balance_paise" numeric DEFAULT 0,
    "is_system" boolean DEFAULT false,
    "is_active" boolean DEFAULT true,
    "notes" varchar,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );

  CREATE TABLE IF NOT EXISTS "financial_agreements" (
    "id" serial PRIMARY KEY NOT NULL,
    "allocation_id" integer NOT NULL,
    "student_id" integer,
    "teacher_id" integer,
    "parent_monthly_fee_paise" numeric NOT NULL,
    "teacher_monthly_payout_paise" numeric NOT NULL,
    "wellfind_commission_paise" numeric NOT NULL,
    "commission_percent" numeric NOT NULL,
    "collection_mode" "enum_financial_agreements_collection_mode" DEFAULT 'hybrid' NOT NULL,
    "effective_from" timestamp(3) with time zone NOT NULL,
    "effective_to" timestamp(3) with time zone,
    "is_active" boolean DEFAULT true,
    "override_approved" boolean DEFAULT false,
    "override_reason" varchar,
    "override_by_id" integer,
    "created_by_id" integer,
    "notes" varchar,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );

  CREATE TABLE IF NOT EXISTS "monthly_commission_records" (
    "id" serial PRIMARY KEY NOT NULL,
    "idempotency_key" varchar NOT NULL,
    "allocation_id" integer NOT NULL,
    "agreement_id" integer,
    "student_id" integer,
    "teacher_id" integer,
    "period_month" varchar NOT NULL,
    "active_days" numeric NOT NULL,
    "total_days_in_month" numeric NOT NULL,
    "proration_factor" numeric DEFAULT 1 NOT NULL,
    "parent_fee_paise" numeric NOT NULL,
    "teacher_payable_paise" numeric NOT NULL,
    "commission_paise" numeric NOT NULL,
    "commission_percent" numeric NOT NULL,
    "collection_mode" "enum_monthly_commission_records_collection_mode" DEFAULT 'hybrid' NOT NULL,
    "tuition_collection_status" "enum_monthly_commission_records_tuition_collection_status" DEFAULT 'pending' NOT NULL,
    "collected_amount_paise" numeric DEFAULT 0,
    "commission_status" "enum_monthly_commission_records_commission_status" DEFAULT 'accrued' NOT NULL,
    "payout_status" "enum_monthly_commission_records_payout_status" DEFAULT 'pending' NOT NULL,
    "paid_amount_paise" numeric DEFAULT 0,
    "payout_reference" varchar,
    "notes" varchar,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );

  CREATE TABLE IF NOT EXISTS "business_expenses" (
    "id" serial PRIMARY KEY NOT NULL,
    "title" varchar NOT NULL,
    "category" varchar NOT NULL,
    "subcategory" varchar NOT NULL,
    "description" varchar,
    "amount_paise" numeric NOT NULL,
    "payment_date" timestamp(3) with time zone,
    "due_date" timestamp(3) with time zone,
    "payment_method" "enum_business_expenses_payment_method" DEFAULT 'bank_transfer' NOT NULL,
    "vendor" varchar,
    "invoice_number" varchar,
    "receipt_file_id" integer,
    "receipt_url" varchar,
    "is_recurring" boolean DEFAULT false,
    "recurrence_frequency" "enum_business_expenses_recurrence_frequency" DEFAULT 'one_time' NOT NULL,
    "next_due_date" timestamp(3) with time zone,
    "parent_schedule_id" integer,
    "occurrence_key" varchar,
    "payment_status" "enum_business_expenses_payment_status" DEFAULT 'pending' NOT NULL,
    "created_by_id" integer,
    "approved_by_id" integer,
    "approved_at" timestamp(3) with time zone,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );

  CREATE TABLE IF NOT EXISTS "financial_transactions" (
    "id" serial PRIMARY KEY NOT NULL,
    "transaction_code" varchar NOT NULL,
    "idempotency_key" varchar NOT NULL,
    "transaction_date" timestamp(3) with time zone NOT NULL,
    "transaction_type" "enum_financial_transactions_transaction_type" NOT NULL,
    "financial_category" "enum_financial_transactions_financial_category" NOT NULL,
    "source_module" "enum_financial_transactions_source_module" NOT NULL,
    "collection_mode" "enum_financial_transactions_collection_mode" DEFAULT 'platform' NOT NULL,
    "debit_account_id" integer,
    "credit_account_id" integer,
    "gross_amount_paise" numeric NOT NULL,
    "direct_cost_paise" numeric DEFAULT 0,
    "net_amount_paise" numeric NOT NULL,
    "currency" varchar DEFAULT 'INR',
    "payment_method" varchar,
    "payment_status" "enum_financial_transactions_payment_status" DEFAULT 'settled' NOT NULL,
    "is_test_mode" boolean DEFAULT false,
    "reference_id" varchar,
    "description" varchar,
    "student_id" integer,
    "teacher_id" integer,
    "allocation_id" integer,
    "enquiry_test_id" integer,
    "student_test_payment_id" integer,
    "payment_id" integer,
    "teacher_payout_id" integer,
    "expense_id" integer,
    "commission_record_id" integer,
    "reversal_of_id" integer,
    "rate_snapshot" jsonb,
    "created_by_id" integer,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );

  CREATE TABLE IF NOT EXISTS "financial_scenarios" (
    "id" serial PRIMARY KEY NOT NULL,
    "name" varchar NOT NULL,
    "description" varchar,
    "forecast_months" numeric DEFAULT 1 NOT NULL,
    "assumptions" jsonb NOT NULL,
    "projections" jsonb NOT NULL,
    "created_by_id" integer,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );

  CREATE TABLE IF NOT EXISTS "financial_audit_logs" (
    "id" serial PRIMARY KEY NOT NULL,
    "action" varchar NOT NULL,
    "entity_type" varchar NOT NULL,
    "entity_id" varchar,
    "actor_id" integer,
    "reason" varchar,
    "before" jsonb,
    "after" jsonb,
    "occurred_at" timestamp(3) with time zone NOT NULL,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );

  CREATE TABLE IF NOT EXISTS "financial_settings" (
    "id" serial PRIMARY KEY NOT NULL,
    "min_commission_percent" numeric DEFAULT 5 NOT NULL,
    "max_commission_percent" numeric DEFAULT 25 NOT NULL,
    "default_commission_percent" numeric DEFAULT 15 NOT NULL,
    "allow_commission_override" boolean DEFAULT true,
    "physical_assessment_fee" numeric DEFAULT 99 NOT NULL,
    "online_assessment_fee" numeric DEFAULT 49 NOT NULL,
    "physical_tester_share_percent" numeric DEFAULT 50 NOT NULL,
    "online_tester_share_percent" numeric DEFAULT 20 NOT NULL,
    "currency" varchar DEFAULT 'INR' NOT NULL,
    "currency_symbol" varchar DEFAULT '₹' NOT NULL,
    "timezone" varchar DEFAULT 'Asia/Kolkata' NOT NULL,
    "financial_year_start_month" numeric DEFAULT 4 NOT NULL,
    "default_reporting_period" "enum_financial_settings_default_reporting_period" DEFAULT 'this_month' NOT NULL,
    "payment_collection_mode" "enum_financial_settings_payment_collection_mode" DEFAULT 'hybrid' NOT NULL,
    "revenue_recognition_policy" "enum_financial_settings_revenue_recognition_policy" DEFAULT 'accrual_on_active' NOT NULL,
    "proration_policy" "enum_financial_settings_proration_policy" DEFAULT 'calendar_days' NOT NULL,
    "payout_config_default_payout_method" "enum_financial_settings_payout_config_default_payout_method" DEFAULT 'upi',
    "payout_config_payout_day_of_month" numeric DEFAULT 5,
    "payout_config_auto_generate_monthly_records" boolean DEFAULT true,
    "custom_expense_categories" jsonb DEFAULT '[{"category":"Infrastructure","subcategories":["VPS / Server","Database Hosting","Domain","SSL","Cloud Storage","CDN","Backup"]},{"category":"Application","subcategories":["Third-party APIs","Email Services","SMS Services","Payment Gateway Charges","Software Subscriptions","Developer Tools","Other Application Costs"]},{"category":"Marketing","subcategories":["Google Ads","Meta Ads","Social Media Marketing","Influencer Marketing","Offline Marketing","Content Creation","Promotional Campaigns"]},{"category":"Operations","subcategories":["Employee Salaries","Administrative Expenses","Office Expenses","Internet","Electricity","Travel","Customer Support","Other Operational Costs"]},{"category":"Business","subcategories":["Legal","Accounting","Consultancy","Miscellaneous"]}]'::jsonb,
    "future_revenue_sources_online_courses_enabled" boolean DEFAULT false,
    "future_revenue_sources_educational_content_enabled" boolean DEFAULT false,
    "future_revenue_sources_google_adsense_enabled" boolean DEFAULT false,
    "future_revenue_sources_future_academic_services_enabled" boolean DEFAULT false,
    "updated_at" timestamp(3) with time zone,
    "created_at" timestamp(3) with time zone
  );

  ALTER TABLE "enquiry_tests" ADD COLUMN IF NOT EXISTS "payment_refunded_at" timestamp(3) with time zone;
  ALTER TABLE "enquiry_tests" ADD COLUMN IF NOT EXISTS "payment_refund_reason" varchar;
  ALTER TABLE "enquiry_tests" ADD COLUMN IF NOT EXISTS "tester_share_percent" numeric;
  ALTER TABLE "enquiry_tests" ADD COLUMN IF NOT EXISTS "tester_payout_paise" numeric;
  ALTER TABLE "enquiry_tests" ADD COLUMN IF NOT EXISTS "wellfind_share_paise" numeric;
  ALTER TABLE "enquiry_tests" ADD COLUMN IF NOT EXISTS "tester_payout_status" "enum_enquiry_tests_tester_payout_status" DEFAULT 'pending';
  ALTER TABLE "enquiry_tests" ADD COLUMN IF NOT EXISTS "tester_payout_paid_at" timestamp(3) with time zone;
  ALTER TABLE "enquiry_tests" ADD COLUMN IF NOT EXISTS "tester_payout_reference" varchar;
  ALTER TABLE "enquiry_tests" ADD COLUMN IF NOT EXISTS "rate_snapshot" jsonb;

  ALTER TABLE "teacher_payouts" ADD COLUMN IF NOT EXISTS "status" "enum_teacher_payouts_status" DEFAULT 'paid' NOT NULL;
  ALTER TABLE "teacher_payouts" ADD COLUMN IF NOT EXISTS "is_partial" boolean DEFAULT false;
  ALTER TABLE "teacher_payouts" ADD COLUMN IF NOT EXISTS "approved_by_id" integer;
  ALTER TABLE "teacher_payouts" ADD COLUMN IF NOT EXISTS "approved_at" timestamp(3) with time zone;
  ALTER TABLE "teacher_payouts" ADD COLUMN IF NOT EXISTS "reversal_transaction_id" varchar;

  ALTER TABLE "teacher_allocations" ADD COLUMN IF NOT EXISTS "collection_mode" "enum_teacher_allocations_collection_mode" DEFAULT 'hybrid';
  ALTER TABLE "teacher_allocations" ADD COLUMN IF NOT EXISTS "effective_start_date" timestamp(3) with time zone;
  ALTER TABLE "teacher_allocations" ADD COLUMN IF NOT EXISTS "effective_end_date" timestamp(3) with time zone;
  ALTER TABLE "teacher_allocations" ADD COLUMN IF NOT EXISTS "paused_at" timestamp(3) with time zone;
  ALTER TABLE "teacher_allocations" ADD COLUMN IF NOT EXISTS "replaced_from_allocation_id" integer;
  ALTER TABLE "teacher_allocations" ADD COLUMN IF NOT EXISTS "commission_override_reason" varchar;
  ALTER TABLE "teacher_allocations" ADD COLUMN IF NOT EXISTS "commission_override_by_id" integer;

  ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "enquiry_test_id" integer;
  ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "allocation_id" integer;

  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "financial_accounts_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "financial_agreements_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "monthly_commission_records_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "business_expenses_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "financial_transactions_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "financial_scenarios_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "financial_audit_logs_id" integer;

  DO $$ BEGIN ALTER TABLE "financial_agreements" ADD CONSTRAINT "financial_agreements_allocation_id_teacher_allocations_id_fk" FOREIGN KEY ("allocation_id") REFERENCES "public"."teacher_allocations"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN ALTER TABLE "financial_agreements" ADD CONSTRAINT "financial_agreements_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN ALTER TABLE "financial_agreements" ADD CONSTRAINT "financial_agreements_teacher_id_teacher_profiles_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."teacher_profiles"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN ALTER TABLE "financial_agreements" ADD CONSTRAINT "financial_agreements_override_by_id_users_id_fk" FOREIGN KEY ("override_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN ALTER TABLE "financial_agreements" ADD CONSTRAINT "financial_agreements_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;

  DO $$ BEGIN ALTER TABLE "monthly_commission_records" ADD CONSTRAINT "monthly_commission_records_allocation_id_teacher_allocations_id_fk" FOREIGN KEY ("allocation_id") REFERENCES "public"."teacher_allocations"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN ALTER TABLE "monthly_commission_records" ADD CONSTRAINT "monthly_commission_records_agreement_id_financial_agreements_id_fk" FOREIGN KEY ("agreement_id") REFERENCES "public"."financial_agreements"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN ALTER TABLE "monthly_commission_records" ADD CONSTRAINT "monthly_commission_records_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN ALTER TABLE "monthly_commission_records" ADD CONSTRAINT "monthly_commission_records_teacher_id_teacher_profiles_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."teacher_profiles"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;

  DO $$ BEGIN ALTER TABLE "business_expenses" ADD CONSTRAINT "business_expenses_receipt_file_id_user_files_id_fk" FOREIGN KEY ("receipt_file_id") REFERENCES "public"."user_files"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN ALTER TABLE "business_expenses" ADD CONSTRAINT "business_expenses_parent_schedule_id_business_expenses_id_fk" FOREIGN KEY ("parent_schedule_id") REFERENCES "public"."business_expenses"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN ALTER TABLE "business_expenses" ADD CONSTRAINT "business_expenses_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN ALTER TABLE "business_expenses" ADD CONSTRAINT "business_expenses_approved_by_id_users_id_fk" FOREIGN KEY ("approved_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;

  DO $$ BEGIN ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_debit_account_id_financial_accounts_id_fk" FOREIGN KEY ("debit_account_id") REFERENCES "public"."financial_accounts"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_credit_account_id_financial_accounts_id_fk" FOREIGN KEY ("credit_account_id") REFERENCES "public"."financial_accounts"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_teacher_id_teacher_profiles_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."teacher_profiles"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_allocation_id_teacher_allocations_id_fk" FOREIGN KEY ("allocation_id") REFERENCES "public"."teacher_allocations"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_enquiry_test_id_enquiry_tests_id_fk" FOREIGN KEY ("enquiry_test_id") REFERENCES "public"."enquiry_tests"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_student_test_payment_id_student_test_payments_id_fk" FOREIGN KEY ("student_test_payment_id") REFERENCES "public"."student_test_payments"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_payment_id_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_teacher_payout_id_teacher_payouts_id_fk" FOREIGN KEY ("teacher_payout_id") REFERENCES "public"."teacher_payouts"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_expense_id_business_expenses_id_fk" FOREIGN KEY ("expense_id") REFERENCES "public"."business_expenses"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_commission_record_id_monthly_commission_records_id_fk" FOREIGN KEY ("commission_record_id") REFERENCES "public"."monthly_commission_records"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_reversal_of_id_financial_transactions_id_fk" FOREIGN KEY ("reversal_of_id") REFERENCES "public"."financial_transactions"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;

  DO $$ BEGIN ALTER TABLE "financial_scenarios" ADD CONSTRAINT "financial_scenarios_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN ALTER TABLE "financial_audit_logs" ADD CONSTRAINT "financial_audit_logs_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;

  DO $$ BEGIN ALTER TABLE "teacher_payouts" ADD CONSTRAINT "teacher_payouts_approved_by_id_users_id_fk" FOREIGN KEY ("approved_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN ALTER TABLE "teacher_allocations" ADD CONSTRAINT "teacher_allocations_replaced_from_allocation_id_teacher_allocations_id_fk" FOREIGN KEY ("replaced_from_allocation_id") REFERENCES "public"."teacher_allocations"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN ALTER TABLE "teacher_allocations" ADD CONSTRAINT "teacher_allocations_commission_override_by_id_users_id_fk" FOREIGN KEY ("commission_override_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN ALTER TABLE "payments" ADD CONSTRAINT "payments_enquiry_test_id_enquiry_tests_id_fk" FOREIGN KEY ("enquiry_test_id") REFERENCES "public"."enquiry_tests"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN ALTER TABLE "payments" ADD CONSTRAINT "payments_allocation_id_teacher_allocations_id_fk" FOREIGN KEY ("allocation_id") REFERENCES "public"."teacher_allocations"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;

  DO $$ BEGIN ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_financial_accounts_fk" FOREIGN KEY ("financial_accounts_id") REFERENCES "public"."financial_accounts"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_financial_agreements_fk" FOREIGN KEY ("financial_agreements_id") REFERENCES "public"."financial_agreements"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_monthly_commission_records_fk" FOREIGN KEY ("monthly_commission_records_id") REFERENCES "public"."monthly_commission_records"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_business_expenses_fk" FOREIGN KEY ("business_expenses_id") REFERENCES "public"."business_expenses"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_financial_transactions_fk" FOREIGN KEY ("financial_transactions_id") REFERENCES "public"."financial_transactions"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_financial_scenarios_fk" FOREIGN KEY ("financial_scenarios_id") REFERENCES "public"."financial_scenarios"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_financial_audit_logs_fk" FOREIGN KEY ("financial_audit_logs_id") REFERENCES "public"."financial_audit_logs"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;

  CREATE UNIQUE INDEX IF NOT EXISTS "financial_accounts_code_idx" ON "financial_accounts" USING btree ("code");
  CREATE INDEX IF NOT EXISTS "financial_accounts_account_type_idx" ON "financial_accounts" USING btree ("account_type");
  CREATE INDEX IF NOT EXISTS "financial_agreements_allocation_idx" ON "financial_agreements" USING btree ("allocation_id");
  CREATE INDEX IF NOT EXISTS "financial_agreements_is_active_idx" ON "financial_agreements" USING btree ("is_active");
  CREATE UNIQUE INDEX IF NOT EXISTS "monthly_commission_records_idempotency_key_idx" ON "monthly_commission_records" USING btree ("idempotency_key");
  CREATE INDEX IF NOT EXISTS "monthly_commission_records_allocation_idx" ON "monthly_commission_records" USING btree ("allocation_id");
  CREATE INDEX IF NOT EXISTS "monthly_commission_records_period_month_idx" ON "monthly_commission_records" USING btree ("period_month");
  CREATE UNIQUE INDEX IF NOT EXISTS "business_expenses_occurrence_key_idx" ON "business_expenses" USING btree ("occurrence_key");
  CREATE INDEX IF NOT EXISTS "business_expenses_category_idx" ON "business_expenses" USING btree ("category");
  CREATE INDEX IF NOT EXISTS "business_expenses_payment_status_idx" ON "business_expenses" USING btree ("payment_status");
  CREATE UNIQUE INDEX IF NOT EXISTS "financial_transactions_transaction_code_idx" ON "financial_transactions" USING btree ("transaction_code");
  CREATE UNIQUE INDEX IF NOT EXISTS "financial_transactions_idempotency_key_idx" ON "financial_transactions" USING btree ("idempotency_key");
  CREATE INDEX IF NOT EXISTS "financial_transactions_transaction_date_idx" ON "financial_transactions" USING btree ("transaction_date");
  CREATE INDEX IF NOT EXISTS "financial_transactions_transaction_type_idx" ON "financial_transactions" USING btree ("transaction_type");
  CREATE INDEX IF NOT EXISTS "financial_transactions_payment_status_idx" ON "financial_transactions" USING btree ("payment_status");
  CREATE INDEX IF NOT EXISTS "financial_audit_logs_occurred_at_idx" ON "financial_audit_logs" USING btree ("occurred_at");
  CREATE INDEX IF NOT EXISTS "enquiry_tests_tester_payout_status_idx" ON "enquiry_tests" USING btree ("tester_payout_status");
  CREATE INDEX IF NOT EXISTS "teacher_payouts_status_idx" ON "teacher_payouts" USING btree ("status");
  CREATE INDEX IF NOT EXISTS "payments_enquiry_test_idx" ON "payments" USING btree ("enquiry_test_id");
  CREATE INDEX IF NOT EXISTS "payments_allocation_idx" ON "payments" USING btree ("allocation_id");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  DROP TABLE IF EXISTS "financial_audit_logs" CASCADE;
  DROP TABLE IF EXISTS "financial_scenarios" CASCADE;
  DROP TABLE IF EXISTS "financial_transactions" CASCADE;
  DROP TABLE IF EXISTS "business_expenses" CASCADE;
  DROP TABLE IF EXISTS "monthly_commission_records" CASCADE;
  DROP TABLE IF EXISTS "financial_agreements" CASCADE;
  DROP TABLE IF EXISTS "financial_accounts" CASCADE;
  DROP TABLE IF EXISTS "financial_settings" CASCADE;
  `)
}
