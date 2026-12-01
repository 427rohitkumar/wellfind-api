import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_student_enquiries_inquiry_intent" AS ENUM('tutor_only', 'test_and_tutor');
  CREATE TYPE "public"."enum_student_enquiries_preferred_test_mode" AS ENUM('digital', 'physical');
  CREATE TYPE "public"."enum_enquiry_tests_tester_payout_status" AS ENUM('pending', 'approved', 'paid', 'cancelled');
  CREATE TYPE "public"."enum_teacher_payouts_status" AS ENUM('pending', 'approved', 'processing', 'paid', 'failed', 'cancelled');
  CREATE TYPE "public"."enum_teacher_allocations_collection_mode" AS ENUM('platform', 'direct_to_teacher', 'hybrid');
  CREATE TYPE "public"."enum_financial_accounts_account_type" AS ENUM('asset', 'liability', 'revenue', 'expense');
  CREATE TYPE "public"."enum_financial_accounts_sub_type" AS ENUM('cash', 'bank', 'clearing', 'receivable', 'payable', 'revenue', 'expense');
  CREATE TYPE "public"."enum_financial_agreements_collection_mode" AS ENUM('platform', 'direct_to_teacher', 'hybrid');
  CREATE TYPE "public"."enum_monthly_commission_records_collection_mode" AS ENUM('platform', 'direct_to_teacher', 'hybrid');
  CREATE TYPE "public"."enum_monthly_commission_records_tuition_collection_status" AS ENUM('pending', 'partial', 'collected', 'direct_to_teacher', 'waived', 'cancelled');
  CREATE TYPE "public"."enum_monthly_commission_records_commission_status" AS ENUM('accrued', 'collected', 'receivable', 'waived', 'reversed');
  CREATE TYPE "public"."enum_monthly_commission_records_payout_status" AS ENUM('pending', 'approved', 'processing', 'paid', 'failed', 'cancelled');
  CREATE TYPE "public"."enum_business_expenses_payment_method" AS ENUM('upi', 'bank_transfer', 'card', 'cash', 'razorpay', 'other');
  CREATE TYPE "public"."enum_business_expenses_recurrence_frequency" AS ENUM('one_time', 'monthly', 'quarterly', 'annual');
  CREATE TYPE "public"."enum_business_expenses_payment_status" AS ENUM('pending', 'approved', 'paid', 'overdue', 'cancelled');
  CREATE TYPE "public"."enum_financial_transactions_transaction_type" AS ENUM('tuition_collection', 'teacher_commission', 'physical_assessment_collection', 'online_assessment_collection', 'teacher_registration_fee', 'course_revenue', 'advertising_revenue', 'other_income', 'teacher_payout', 'tester_payout', 'marketing_expense', 'server_expense', 'application_expense', 'operational_expense', 'other_expense', 'refund', 'reversal', 'payment_failure', 'receivable', 'payable', 'adjustment');
  CREATE TYPE "public"."enum_financial_transactions_financial_category" AS ENUM('revenue', 'direct_cost', 'operating_expense', 'asset_movement', 'liability_movement', 'adjustment');
  CREATE TYPE "public"."enum_financial_transactions_source_module" AS ENUM('allocations', 'payouts', 'assessments', 'registration', 'expenses', 'manual', 'courses', 'advertising');
  CREATE TYPE "public"."enum_financial_transactions_collection_mode" AS ENUM('platform', 'direct_to_teacher', 'hybrid');
  CREATE TYPE "public"."enum_financial_transactions_payment_status" AS ENUM('pending', 'settled', 'failed', 'refunded', 'reversed', 'cancelled');
  CREATE TYPE "public"."enum_financial_settings_default_reporting_period" AS ENUM('today', 'yesterday', 'last_7_days', 'last_30_days', 'this_month', 'last_month', 'this_quarter', 'this_year');
  CREATE TYPE "public"."enum_financial_settings_payment_collection_mode" AS ENUM('platform', 'direct_to_teacher', 'hybrid');
  CREATE TYPE "public"."enum_financial_settings_revenue_recognition_policy" AS ENUM('accrual_on_active', 'cash_on_collection');
  CREATE TYPE "public"."enum_financial_settings_proration_policy" AS ENUM('calendar_days', 'exact_30_days', 'no_proration');
  CREATE TYPE "public"."enum_financial_settings_payout_config_default_payout_method" AS ENUM('upi', 'bank_transfer', 'razorpay');
  ALTER TYPE "public"."enum_enquiry_tests_payment_status" ADD VALUE 'failed';
  ALTER TYPE "public"."enum_enquiry_tests_payment_status" ADD VALUE 'refunded';
  ALTER TYPE "public"."enum_teacher_allocations_status" ADD VALUE 'paused' BEFORE 'completed';
  ALTER TYPE "public"."enum_payments_category" ADD VALUE 'enquiry_test' BEFORE 'other';
  CREATE TABLE "teacher_feedbacks" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"allocation_id" integer NOT NULL,
  	"student_id" integer NOT NULL,
  	"teacher_id" integer NOT NULL,
  	"rating" numeric NOT NULL,
  	"satisfied" boolean DEFAULT true,
  	"message" varchar NOT NULL,
  	"submitted_via" varchar DEFAULT 'link',
  	"submitted_at" timestamp(3) with time zone NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "teacher_allocations_learning_targets" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"title" varchar NOT NULL,
  	"period" varchar DEFAULT 'monthly',
  	"target_date" timestamp(3) with time zone,
  	"status" varchar DEFAULT 'pending',
  	"notes" varchar
  );
  
  CREATE TABLE "financial_accounts" (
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
  
  CREATE TABLE "financial_agreements" (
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
  
  CREATE TABLE "monthly_commission_records" (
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
  
  CREATE TABLE "business_expenses" (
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
  
  CREATE TABLE "financial_transactions" (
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
  
  CREATE TABLE "financial_scenarios" (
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
  
  CREATE TABLE "financial_audit_logs" (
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
  
  CREATE TABLE "financial_settings" (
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
  
  ALTER TABLE "student_enquiries" ADD COLUMN "inquiry_intent" "enum_student_enquiries_inquiry_intent" DEFAULT 'tutor_only';
  ALTER TABLE "student_enquiries" ADD COLUMN "preferred_test_mode" "enum_student_enquiries_preferred_test_mode";
  ALTER TABLE "student_enquiries" ADD COLUMN "test_skipped" boolean DEFAULT false;
  ALTER TABLE "student_enquiries" ADD COLUMN "test_skipped_at" timestamp(3) with time zone;
  ALTER TABLE "students" ADD COLUMN "full_address" varchar;
  ALTER TABLE "students" ADD COLUMN "address_landmark" varchar;
  ALTER TABLE "students" ADD COLUMN "pincode" varchar;
  ALTER TABLE "students" ADD COLUMN "address_update_token" varchar;
  ALTER TABLE "students" ADD COLUMN "address_updated_at" timestamp(3) with time zone;
  ALTER TABLE "students" ADD COLUMN "address_updated_by" varchar;
  ALTER TABLE "enquiry_tests" ADD COLUMN "payment_payment_token" varchar;
  ALTER TABLE "enquiry_tests" ADD COLUMN "payment_razorpay_order_id" varchar;
  ALTER TABLE "enquiry_tests" ADD COLUMN "payment_refunded_at" timestamp(3) with time zone;
  ALTER TABLE "enquiry_tests" ADD COLUMN "payment_refund_reason" varchar;
  ALTER TABLE "enquiry_tests" ADD COLUMN "tester_share_percent" numeric;
  ALTER TABLE "enquiry_tests" ADD COLUMN "tester_payout_paise" numeric;
  ALTER TABLE "enquiry_tests" ADD COLUMN "wellfind_share_paise" numeric;
  ALTER TABLE "enquiry_tests" ADD COLUMN "tester_payout_status" "enum_enquiry_tests_tester_payout_status" DEFAULT 'pending';
  ALTER TABLE "enquiry_tests" ADD COLUMN "tester_payout_paid_at" timestamp(3) with time zone;
  ALTER TABLE "enquiry_tests" ADD COLUMN "tester_payout_reference" varchar;
  ALTER TABLE "enquiry_tests" ADD COLUMN "rate_snapshot" jsonb;
  ALTER TABLE "teaching_sessions" ADD COLUMN "student_focus" numeric;
  ALTER TABLE "teaching_sessions" ADD COLUMN "homework_done" boolean;
  ALTER TABLE "teaching_sessions" ADD COLUMN "behaviour_note" varchar;
  ALTER TABLE "teaching_sessions" ADD COLUMN "skills_note" varchar;
  ALTER TABLE "teacher_payouts" ADD COLUMN "status" "enum_teacher_payouts_status" DEFAULT 'paid' NOT NULL;
  ALTER TABLE "teacher_payouts" ADD COLUMN "is_partial" boolean DEFAULT false;
  ALTER TABLE "teacher_payouts" ADD COLUMN "approved_by_id" integer;
  ALTER TABLE "teacher_payouts" ADD COLUMN "approved_at" timestamp(3) with time zone;
  ALTER TABLE "teacher_payouts" ADD COLUMN "reversal_transaction_id" varchar;
  ALTER TABLE "teacher_allocations" ADD COLUMN "collection_mode" "enum_teacher_allocations_collection_mode" DEFAULT 'hybrid';
  ALTER TABLE "teacher_allocations" ADD COLUMN "effective_start_date" timestamp(3) with time zone;
  ALTER TABLE "teacher_allocations" ADD COLUMN "effective_end_date" timestamp(3) with time zone;
  ALTER TABLE "teacher_allocations" ADD COLUMN "paused_at" timestamp(3) with time zone;
  ALTER TABLE "teacher_allocations" ADD COLUMN "replaced_from_allocation_id" integer;
  ALTER TABLE "teacher_allocations" ADD COLUMN "commission_override_reason" varchar;
  ALTER TABLE "teacher_allocations" ADD COLUMN "commission_override_by_id" integer;
  ALTER TABLE "teacher_allocations" ADD COLUMN "report_share_token" varchar;
  ALTER TABLE "teacher_allocations" ADD COLUMN "feedback_token" varchar;
  ALTER TABLE "payments" ADD COLUMN "enquiry_test_id" integer;
  ALTER TABLE "payments" ADD COLUMN "allocation_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "teacher_feedbacks_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "financial_accounts_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "financial_agreements_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "monthly_commission_records_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "business_expenses_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "financial_transactions_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "financial_scenarios_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "financial_audit_logs_id" integer;
  ALTER TABLE "teacher_feedbacks" ADD CONSTRAINT "teacher_feedbacks_allocation_id_teacher_allocations_id_fk" FOREIGN KEY ("allocation_id") REFERENCES "public"."teacher_allocations"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "teacher_feedbacks" ADD CONSTRAINT "teacher_feedbacks_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "teacher_feedbacks" ADD CONSTRAINT "teacher_feedbacks_teacher_id_teacher_profiles_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."teacher_profiles"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "teacher_allocations_learning_targets" ADD CONSTRAINT "teacher_allocations_learning_targets_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."teacher_allocations"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "financial_agreements" ADD CONSTRAINT "financial_agreements_allocation_id_teacher_allocations_id_fk" FOREIGN KEY ("allocation_id") REFERENCES "public"."teacher_allocations"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "financial_agreements" ADD CONSTRAINT "financial_agreements_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "financial_agreements" ADD CONSTRAINT "financial_agreements_teacher_id_teacher_profiles_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."teacher_profiles"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "financial_agreements" ADD CONSTRAINT "financial_agreements_override_by_id_users_id_fk" FOREIGN KEY ("override_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "financial_agreements" ADD CONSTRAINT "financial_agreements_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "monthly_commission_records" ADD CONSTRAINT "monthly_commission_records_allocation_id_teacher_allocations_id_fk" FOREIGN KEY ("allocation_id") REFERENCES "public"."teacher_allocations"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "monthly_commission_records" ADD CONSTRAINT "monthly_commission_records_agreement_id_financial_agreements_id_fk" FOREIGN KEY ("agreement_id") REFERENCES "public"."financial_agreements"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "monthly_commission_records" ADD CONSTRAINT "monthly_commission_records_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "monthly_commission_records" ADD CONSTRAINT "monthly_commission_records_teacher_id_teacher_profiles_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."teacher_profiles"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "business_expenses" ADD CONSTRAINT "business_expenses_receipt_file_id_user_files_id_fk" FOREIGN KEY ("receipt_file_id") REFERENCES "public"."user_files"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "business_expenses" ADD CONSTRAINT "business_expenses_parent_schedule_id_business_expenses_id_fk" FOREIGN KEY ("parent_schedule_id") REFERENCES "public"."business_expenses"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "business_expenses" ADD CONSTRAINT "business_expenses_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "business_expenses" ADD CONSTRAINT "business_expenses_approved_by_id_users_id_fk" FOREIGN KEY ("approved_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_debit_account_id_financial_accounts_id_fk" FOREIGN KEY ("debit_account_id") REFERENCES "public"."financial_accounts"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_credit_account_id_financial_accounts_id_fk" FOREIGN KEY ("credit_account_id") REFERENCES "public"."financial_accounts"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_teacher_id_teacher_profiles_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."teacher_profiles"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_allocation_id_teacher_allocations_id_fk" FOREIGN KEY ("allocation_id") REFERENCES "public"."teacher_allocations"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_enquiry_test_id_enquiry_tests_id_fk" FOREIGN KEY ("enquiry_test_id") REFERENCES "public"."enquiry_tests"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_student_test_payment_id_student_test_payments_id_fk" FOREIGN KEY ("student_test_payment_id") REFERENCES "public"."student_test_payments"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_payment_id_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_teacher_payout_id_teacher_payouts_id_fk" FOREIGN KEY ("teacher_payout_id") REFERENCES "public"."teacher_payouts"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_expense_id_business_expenses_id_fk" FOREIGN KEY ("expense_id") REFERENCES "public"."business_expenses"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_commission_record_id_monthly_commission_records_id_fk" FOREIGN KEY ("commission_record_id") REFERENCES "public"."monthly_commission_records"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_reversal_of_id_financial_transactions_id_fk" FOREIGN KEY ("reversal_of_id") REFERENCES "public"."financial_transactions"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "financial_scenarios" ADD CONSTRAINT "financial_scenarios_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "financial_audit_logs" ADD CONSTRAINT "financial_audit_logs_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "teacher_feedbacks_allocation_idx" ON "teacher_feedbacks" USING btree ("allocation_id");
  CREATE INDEX "teacher_feedbacks_student_idx" ON "teacher_feedbacks" USING btree ("student_id");
  CREATE INDEX "teacher_feedbacks_teacher_idx" ON "teacher_feedbacks" USING btree ("teacher_id");
  CREATE INDEX "teacher_feedbacks_updated_at_idx" ON "teacher_feedbacks" USING btree ("updated_at");
  CREATE INDEX "teacher_feedbacks_created_at_idx" ON "teacher_feedbacks" USING btree ("created_at");
  CREATE INDEX "teacher_allocations_learning_targets_order_idx" ON "teacher_allocations_learning_targets" USING btree ("_order");
  CREATE INDEX "teacher_allocations_learning_targets_parent_id_idx" ON "teacher_allocations_learning_targets" USING btree ("_parent_id");
  CREATE UNIQUE INDEX "financial_accounts_code_idx" ON "financial_accounts" USING btree ("code");
  CREATE INDEX "financial_accounts_account_type_idx" ON "financial_accounts" USING btree ("account_type");
  CREATE INDEX "financial_accounts_updated_at_idx" ON "financial_accounts" USING btree ("updated_at");
  CREATE INDEX "financial_accounts_created_at_idx" ON "financial_accounts" USING btree ("created_at");
  CREATE INDEX "financial_agreements_allocation_idx" ON "financial_agreements" USING btree ("allocation_id");
  CREATE INDEX "financial_agreements_student_idx" ON "financial_agreements" USING btree ("student_id");
  CREATE INDEX "financial_agreements_teacher_idx" ON "financial_agreements" USING btree ("teacher_id");
  CREATE INDEX "financial_agreements_effective_from_idx" ON "financial_agreements" USING btree ("effective_from");
  CREATE INDEX "financial_agreements_is_active_idx" ON "financial_agreements" USING btree ("is_active");
  CREATE INDEX "financial_agreements_override_by_idx" ON "financial_agreements" USING btree ("override_by_id");
  CREATE INDEX "financial_agreements_created_by_idx" ON "financial_agreements" USING btree ("created_by_id");
  CREATE INDEX "financial_agreements_updated_at_idx" ON "financial_agreements" USING btree ("updated_at");
  CREATE INDEX "financial_agreements_created_at_idx" ON "financial_agreements" USING btree ("created_at");
  CREATE UNIQUE INDEX "monthly_commission_records_idempotency_key_idx" ON "monthly_commission_records" USING btree ("idempotency_key");
  CREATE INDEX "monthly_commission_records_allocation_idx" ON "monthly_commission_records" USING btree ("allocation_id");
  CREATE INDEX "monthly_commission_records_agreement_idx" ON "monthly_commission_records" USING btree ("agreement_id");
  CREATE INDEX "monthly_commission_records_student_idx" ON "monthly_commission_records" USING btree ("student_id");
  CREATE INDEX "monthly_commission_records_teacher_idx" ON "monthly_commission_records" USING btree ("teacher_id");
  CREATE INDEX "monthly_commission_records_period_month_idx" ON "monthly_commission_records" USING btree ("period_month");
  CREATE INDEX "monthly_commission_records_tuition_collection_status_idx" ON "monthly_commission_records" USING btree ("tuition_collection_status");
  CREATE INDEX "monthly_commission_records_commission_status_idx" ON "monthly_commission_records" USING btree ("commission_status");
  CREATE INDEX "monthly_commission_records_payout_status_idx" ON "monthly_commission_records" USING btree ("payout_status");
  CREATE INDEX "monthly_commission_records_updated_at_idx" ON "monthly_commission_records" USING btree ("updated_at");
  CREATE INDEX "monthly_commission_records_created_at_idx" ON "monthly_commission_records" USING btree ("created_at");
  CREATE INDEX "business_expenses_category_idx" ON "business_expenses" USING btree ("category");
  CREATE INDEX "business_expenses_subcategory_idx" ON "business_expenses" USING btree ("subcategory");
  CREATE INDEX "business_expenses_payment_date_idx" ON "business_expenses" USING btree ("payment_date");
  CREATE INDEX "business_expenses_due_date_idx" ON "business_expenses" USING btree ("due_date");
  CREATE INDEX "business_expenses_receipt_file_idx" ON "business_expenses" USING btree ("receipt_file_id");
  CREATE INDEX "business_expenses_is_recurring_idx" ON "business_expenses" USING btree ("is_recurring");
  CREATE INDEX "business_expenses_next_due_date_idx" ON "business_expenses" USING btree ("next_due_date");
  CREATE INDEX "business_expenses_parent_schedule_idx" ON "business_expenses" USING btree ("parent_schedule_id");
  CREATE UNIQUE INDEX "business_expenses_occurrence_key_idx" ON "business_expenses" USING btree ("occurrence_key");
  CREATE INDEX "business_expenses_payment_status_idx" ON "business_expenses" USING btree ("payment_status");
  CREATE INDEX "business_expenses_created_by_idx" ON "business_expenses" USING btree ("created_by_id");
  CREATE INDEX "business_expenses_approved_by_idx" ON "business_expenses" USING btree ("approved_by_id");
  CREATE INDEX "business_expenses_updated_at_idx" ON "business_expenses" USING btree ("updated_at");
  CREATE INDEX "business_expenses_created_at_idx" ON "business_expenses" USING btree ("created_at");
  CREATE UNIQUE INDEX "financial_transactions_transaction_code_idx" ON "financial_transactions" USING btree ("transaction_code");
  CREATE UNIQUE INDEX "financial_transactions_idempotency_key_idx" ON "financial_transactions" USING btree ("idempotency_key");
  CREATE INDEX "financial_transactions_transaction_date_idx" ON "financial_transactions" USING btree ("transaction_date");
  CREATE INDEX "financial_transactions_transaction_type_idx" ON "financial_transactions" USING btree ("transaction_type");
  CREATE INDEX "financial_transactions_financial_category_idx" ON "financial_transactions" USING btree ("financial_category");
  CREATE INDEX "financial_transactions_source_module_idx" ON "financial_transactions" USING btree ("source_module");
  CREATE INDEX "financial_transactions_debit_account_idx" ON "financial_transactions" USING btree ("debit_account_id");
  CREATE INDEX "financial_transactions_credit_account_idx" ON "financial_transactions" USING btree ("credit_account_id");
  CREATE INDEX "financial_transactions_payment_status_idx" ON "financial_transactions" USING btree ("payment_status");
  CREATE INDEX "financial_transactions_is_test_mode_idx" ON "financial_transactions" USING btree ("is_test_mode");
  CREATE INDEX "financial_transactions_reference_id_idx" ON "financial_transactions" USING btree ("reference_id");
  CREATE INDEX "financial_transactions_student_idx" ON "financial_transactions" USING btree ("student_id");
  CREATE INDEX "financial_transactions_teacher_idx" ON "financial_transactions" USING btree ("teacher_id");
  CREATE INDEX "financial_transactions_allocation_idx" ON "financial_transactions" USING btree ("allocation_id");
  CREATE INDEX "financial_transactions_enquiry_test_idx" ON "financial_transactions" USING btree ("enquiry_test_id");
  CREATE INDEX "financial_transactions_student_test_payment_idx" ON "financial_transactions" USING btree ("student_test_payment_id");
  CREATE INDEX "financial_transactions_payment_idx" ON "financial_transactions" USING btree ("payment_id");
  CREATE INDEX "financial_transactions_teacher_payout_idx" ON "financial_transactions" USING btree ("teacher_payout_id");
  CREATE INDEX "financial_transactions_expense_idx" ON "financial_transactions" USING btree ("expense_id");
  CREATE INDEX "financial_transactions_commission_record_idx" ON "financial_transactions" USING btree ("commission_record_id");
  CREATE INDEX "financial_transactions_reversal_of_idx" ON "financial_transactions" USING btree ("reversal_of_id");
  CREATE INDEX "financial_transactions_created_by_idx" ON "financial_transactions" USING btree ("created_by_id");
  CREATE INDEX "financial_transactions_updated_at_idx" ON "financial_transactions" USING btree ("updated_at");
  CREATE INDEX "financial_transactions_created_at_idx" ON "financial_transactions" USING btree ("created_at");
  CREATE INDEX "financial_scenarios_created_by_idx" ON "financial_scenarios" USING btree ("created_by_id");
  CREATE INDEX "financial_scenarios_updated_at_idx" ON "financial_scenarios" USING btree ("updated_at");
  CREATE INDEX "financial_scenarios_created_at_idx" ON "financial_scenarios" USING btree ("created_at");
  CREATE INDEX "financial_audit_logs_action_idx" ON "financial_audit_logs" USING btree ("action");
  CREATE INDEX "financial_audit_logs_entity_type_idx" ON "financial_audit_logs" USING btree ("entity_type");
  CREATE INDEX "financial_audit_logs_entity_id_idx" ON "financial_audit_logs" USING btree ("entity_id");
  CREATE INDEX "financial_audit_logs_actor_idx" ON "financial_audit_logs" USING btree ("actor_id");
  CREATE INDEX "financial_audit_logs_occurred_at_idx" ON "financial_audit_logs" USING btree ("occurred_at");
  CREATE INDEX "financial_audit_logs_updated_at_idx" ON "financial_audit_logs" USING btree ("updated_at");
  CREATE INDEX "financial_audit_logs_created_at_idx" ON "financial_audit_logs" USING btree ("created_at");
  ALTER TABLE "teacher_payouts" ADD CONSTRAINT "teacher_payouts_approved_by_id_users_id_fk" FOREIGN KEY ("approved_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "teacher_allocations" ADD CONSTRAINT "teacher_allocations_replaced_from_allocation_id_teacher_allocations_id_fk" FOREIGN KEY ("replaced_from_allocation_id") REFERENCES "public"."teacher_allocations"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "teacher_allocations" ADD CONSTRAINT "teacher_allocations_commission_override_by_id_users_id_fk" FOREIGN KEY ("commission_override_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payments" ADD CONSTRAINT "payments_enquiry_test_id_enquiry_tests_id_fk" FOREIGN KEY ("enquiry_test_id") REFERENCES "public"."enquiry_tests"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payments" ADD CONSTRAINT "payments_allocation_id_teacher_allocations_id_fk" FOREIGN KEY ("allocation_id") REFERENCES "public"."teacher_allocations"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_teacher_feedbacks_fk" FOREIGN KEY ("teacher_feedbacks_id") REFERENCES "public"."teacher_feedbacks"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_financial_accounts_fk" FOREIGN KEY ("financial_accounts_id") REFERENCES "public"."financial_accounts"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_financial_agreements_fk" FOREIGN KEY ("financial_agreements_id") REFERENCES "public"."financial_agreements"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_monthly_commission_records_fk" FOREIGN KEY ("monthly_commission_records_id") REFERENCES "public"."monthly_commission_records"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_business_expenses_fk" FOREIGN KEY ("business_expenses_id") REFERENCES "public"."business_expenses"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_financial_transactions_fk" FOREIGN KEY ("financial_transactions_id") REFERENCES "public"."financial_transactions"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_financial_scenarios_fk" FOREIGN KEY ("financial_scenarios_id") REFERENCES "public"."financial_scenarios"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_financial_audit_logs_fk" FOREIGN KEY ("financial_audit_logs_id") REFERENCES "public"."financial_audit_logs"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "student_enquiries_inquiry_intent_idx" ON "student_enquiries" USING btree ("inquiry_intent");
  CREATE INDEX "student_enquiries_test_skipped_idx" ON "student_enquiries" USING btree ("test_skipped");
  CREATE UNIQUE INDEX "students_address_update_token_idx" ON "students" USING btree ("address_update_token");
  CREATE UNIQUE INDEX "enquiry_tests_payment_payment_payment_token_idx" ON "enquiry_tests" USING btree ("payment_payment_token");
  CREATE INDEX "enquiry_tests_payment_payment_razorpay_order_id_idx" ON "enquiry_tests" USING btree ("payment_razorpay_order_id");
  CREATE INDEX "enquiry_tests_tester_payout_status_idx" ON "enquiry_tests" USING btree ("tester_payout_status");
  CREATE INDEX "teacher_payouts_status_idx" ON "teacher_payouts" USING btree ("status");
  CREATE INDEX "teacher_payouts_approved_by_idx" ON "teacher_payouts" USING btree ("approved_by_id");
  CREATE INDEX "teacher_allocations_replaced_from_allocation_idx" ON "teacher_allocations" USING btree ("replaced_from_allocation_id");
  CREATE INDEX "teacher_allocations_commission_override_by_idx" ON "teacher_allocations" USING btree ("commission_override_by_id");
  CREATE UNIQUE INDEX "teacher_allocations_report_share_token_idx" ON "teacher_allocations" USING btree ("report_share_token");
  CREATE UNIQUE INDEX "teacher_allocations_feedback_token_idx" ON "teacher_allocations" USING btree ("feedback_token");
  CREATE INDEX "payments_enquiry_test_idx" ON "payments" USING btree ("enquiry_test_id");
  CREATE INDEX "payments_allocation_idx" ON "payments" USING btree ("allocation_id");
  CREATE INDEX "payload_locked_documents_rels_teacher_feedbacks_id_idx" ON "payload_locked_documents_rels" USING btree ("teacher_feedbacks_id");
  CREATE INDEX "payload_locked_documents_rels_financial_accounts_id_idx" ON "payload_locked_documents_rels" USING btree ("financial_accounts_id");
  CREATE INDEX "payload_locked_documents_rels_financial_agreements_id_idx" ON "payload_locked_documents_rels" USING btree ("financial_agreements_id");
  CREATE INDEX "payload_locked_documents_rels_monthly_commission_records_idx" ON "payload_locked_documents_rels" USING btree ("monthly_commission_records_id");
  CREATE INDEX "payload_locked_documents_rels_business_expenses_id_idx" ON "payload_locked_documents_rels" USING btree ("business_expenses_id");
  CREATE INDEX "payload_locked_documents_rels_financial_transactions_id_idx" ON "payload_locked_documents_rels" USING btree ("financial_transactions_id");
  CREATE INDEX "payload_locked_documents_rels_financial_scenarios_id_idx" ON "payload_locked_documents_rels" USING btree ("financial_scenarios_id");
  CREATE INDEX "payload_locked_documents_rels_financial_audit_logs_id_idx" ON "payload_locked_documents_rels" USING btree ("financial_audit_logs_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "teacher_feedbacks" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "teacher_allocations_learning_targets" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "financial_accounts" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "financial_agreements" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "monthly_commission_records" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "business_expenses" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "financial_transactions" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "financial_scenarios" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "financial_audit_logs" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "financial_settings" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "teacher_feedbacks" CASCADE;
  DROP TABLE "teacher_allocations_learning_targets" CASCADE;
  DROP TABLE "financial_accounts" CASCADE;
  DROP TABLE "financial_agreements" CASCADE;
  DROP TABLE "monthly_commission_records" CASCADE;
  DROP TABLE "business_expenses" CASCADE;
  DROP TABLE "financial_transactions" CASCADE;
  DROP TABLE "financial_scenarios" CASCADE;
  DROP TABLE "financial_audit_logs" CASCADE;
  DROP TABLE "financial_settings" CASCADE;
  ALTER TABLE "teacher_payouts" DROP CONSTRAINT "teacher_payouts_approved_by_id_users_id_fk";
  
  ALTER TABLE "teacher_allocations" DROP CONSTRAINT "teacher_allocations_replaced_from_allocation_id_teacher_allocations_id_fk";
  
  ALTER TABLE "teacher_allocations" DROP CONSTRAINT "teacher_allocations_commission_override_by_id_users_id_fk";
  
  ALTER TABLE "payments" DROP CONSTRAINT "payments_enquiry_test_id_enquiry_tests_id_fk";
  
  ALTER TABLE "payments" DROP CONSTRAINT "payments_allocation_id_teacher_allocations_id_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_teacher_feedbacks_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_financial_accounts_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_financial_agreements_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_monthly_commission_records_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_business_expenses_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_financial_transactions_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_financial_scenarios_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_financial_audit_logs_fk";
  
  ALTER TABLE "enquiry_tests" ALTER COLUMN "payment_status" SET DATA TYPE text;
  ALTER TABLE "enquiry_tests" ALTER COLUMN "payment_status" SET DEFAULT 'pending'::text;
  DROP TYPE "public"."enum_enquiry_tests_payment_status";
  CREATE TYPE "public"."enum_enquiry_tests_payment_status" AS ENUM('pending', 'paid', 'waived');
  ALTER TABLE "enquiry_tests" ALTER COLUMN "payment_status" SET DEFAULT 'pending'::"public"."enum_enquiry_tests_payment_status";
  ALTER TABLE "enquiry_tests" ALTER COLUMN "payment_status" SET DATA TYPE "public"."enum_enquiry_tests_payment_status" USING "payment_status"::"public"."enum_enquiry_tests_payment_status";
  ALTER TABLE "teacher_allocations" ALTER COLUMN "status" SET DATA TYPE text;
  ALTER TABLE "teacher_allocations" ALTER COLUMN "status" SET DEFAULT 'assigned'::text;
  DROP TYPE "public"."enum_teacher_allocations_status";
  CREATE TYPE "public"."enum_teacher_allocations_status" AS ENUM('assigned', 'accepted', 'rejected', 'active', 'completed', 'cancelled');
  ALTER TABLE "teacher_allocations" ALTER COLUMN "status" SET DEFAULT 'assigned'::"public"."enum_teacher_allocations_status";
  ALTER TABLE "teacher_allocations" ALTER COLUMN "status" SET DATA TYPE "public"."enum_teacher_allocations_status" USING "status"::"public"."enum_teacher_allocations_status";
  ALTER TABLE "payments" ALTER COLUMN "category" SET DATA TYPE text;
  DROP TYPE "public"."enum_payments_category";
  CREATE TYPE "public"."enum_payments_category" AS ENUM('teacher_registration', 'tuition_fee', 'other');
  ALTER TABLE "payments" ALTER COLUMN "category" SET DATA TYPE "public"."enum_payments_category" USING "category"::"public"."enum_payments_category";
  DROP INDEX "student_enquiries_inquiry_intent_idx";
  DROP INDEX "student_enquiries_test_skipped_idx";
  DROP INDEX "students_address_update_token_idx";
  DROP INDEX "enquiry_tests_payment_payment_payment_token_idx";
  DROP INDEX "enquiry_tests_payment_payment_razorpay_order_id_idx";
  DROP INDEX "enquiry_tests_tester_payout_status_idx";
  DROP INDEX "teacher_payouts_status_idx";
  DROP INDEX "teacher_payouts_approved_by_idx";
  DROP INDEX "teacher_allocations_replaced_from_allocation_idx";
  DROP INDEX "teacher_allocations_commission_override_by_idx";
  DROP INDEX "teacher_allocations_report_share_token_idx";
  DROP INDEX "teacher_allocations_feedback_token_idx";
  DROP INDEX "payments_enquiry_test_idx";
  DROP INDEX "payments_allocation_idx";
  DROP INDEX "payload_locked_documents_rels_teacher_feedbacks_id_idx";
  DROP INDEX "payload_locked_documents_rels_financial_accounts_id_idx";
  DROP INDEX "payload_locked_documents_rels_financial_agreements_id_idx";
  DROP INDEX "payload_locked_documents_rels_monthly_commission_records_idx";
  DROP INDEX "payload_locked_documents_rels_business_expenses_id_idx";
  DROP INDEX "payload_locked_documents_rels_financial_transactions_id_idx";
  DROP INDEX "payload_locked_documents_rels_financial_scenarios_id_idx";
  DROP INDEX "payload_locked_documents_rels_financial_audit_logs_id_idx";
  ALTER TABLE "student_enquiries" DROP COLUMN "inquiry_intent";
  ALTER TABLE "student_enquiries" DROP COLUMN "preferred_test_mode";
  ALTER TABLE "student_enquiries" DROP COLUMN "test_skipped";
  ALTER TABLE "student_enquiries" DROP COLUMN "test_skipped_at";
  ALTER TABLE "students" DROP COLUMN "full_address";
  ALTER TABLE "students" DROP COLUMN "address_landmark";
  ALTER TABLE "students" DROP COLUMN "pincode";
  ALTER TABLE "students" DROP COLUMN "address_update_token";
  ALTER TABLE "students" DROP COLUMN "address_updated_at";
  ALTER TABLE "students" DROP COLUMN "address_updated_by";
  ALTER TABLE "enquiry_tests" DROP COLUMN "payment_payment_token";
  ALTER TABLE "enquiry_tests" DROP COLUMN "payment_razorpay_order_id";
  ALTER TABLE "enquiry_tests" DROP COLUMN "payment_refunded_at";
  ALTER TABLE "enquiry_tests" DROP COLUMN "payment_refund_reason";
  ALTER TABLE "enquiry_tests" DROP COLUMN "tester_share_percent";
  ALTER TABLE "enquiry_tests" DROP COLUMN "tester_payout_paise";
  ALTER TABLE "enquiry_tests" DROP COLUMN "wellfind_share_paise";
  ALTER TABLE "enquiry_tests" DROP COLUMN "tester_payout_status";
  ALTER TABLE "enquiry_tests" DROP COLUMN "tester_payout_paid_at";
  ALTER TABLE "enquiry_tests" DROP COLUMN "tester_payout_reference";
  ALTER TABLE "enquiry_tests" DROP COLUMN "rate_snapshot";
  ALTER TABLE "teaching_sessions" DROP COLUMN "student_focus";
  ALTER TABLE "teaching_sessions" DROP COLUMN "homework_done";
  ALTER TABLE "teaching_sessions" DROP COLUMN "behaviour_note";
  ALTER TABLE "teaching_sessions" DROP COLUMN "skills_note";
  ALTER TABLE "teacher_payouts" DROP COLUMN "status";
  ALTER TABLE "teacher_payouts" DROP COLUMN "is_partial";
  ALTER TABLE "teacher_payouts" DROP COLUMN "approved_by_id";
  ALTER TABLE "teacher_payouts" DROP COLUMN "approved_at";
  ALTER TABLE "teacher_payouts" DROP COLUMN "reversal_transaction_id";
  ALTER TABLE "teacher_allocations" DROP COLUMN "collection_mode";
  ALTER TABLE "teacher_allocations" DROP COLUMN "effective_start_date";
  ALTER TABLE "teacher_allocations" DROP COLUMN "effective_end_date";
  ALTER TABLE "teacher_allocations" DROP COLUMN "paused_at";
  ALTER TABLE "teacher_allocations" DROP COLUMN "replaced_from_allocation_id";
  ALTER TABLE "teacher_allocations" DROP COLUMN "commission_override_reason";
  ALTER TABLE "teacher_allocations" DROP COLUMN "commission_override_by_id";
  ALTER TABLE "teacher_allocations" DROP COLUMN "report_share_token";
  ALTER TABLE "teacher_allocations" DROP COLUMN "feedback_token";
  ALTER TABLE "payments" DROP COLUMN "enquiry_test_id";
  ALTER TABLE "payments" DROP COLUMN "allocation_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "teacher_feedbacks_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "financial_accounts_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "financial_agreements_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "monthly_commission_records_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "business_expenses_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "financial_transactions_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "financial_scenarios_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "financial_audit_logs_id";
  DROP TYPE "public"."enum_student_enquiries_inquiry_intent";
  DROP TYPE "public"."enum_student_enquiries_preferred_test_mode";
  DROP TYPE "public"."enum_enquiry_tests_tester_payout_status";
  DROP TYPE "public"."enum_teacher_payouts_status";
  DROP TYPE "public"."enum_teacher_allocations_collection_mode";
  DROP TYPE "public"."enum_financial_accounts_account_type";
  DROP TYPE "public"."enum_financial_accounts_sub_type";
  DROP TYPE "public"."enum_financial_agreements_collection_mode";
  DROP TYPE "public"."enum_monthly_commission_records_collection_mode";
  DROP TYPE "public"."enum_monthly_commission_records_tuition_collection_status";
  DROP TYPE "public"."enum_monthly_commission_records_commission_status";
  DROP TYPE "public"."enum_monthly_commission_records_payout_status";
  DROP TYPE "public"."enum_business_expenses_payment_method";
  DROP TYPE "public"."enum_business_expenses_recurrence_frequency";
  DROP TYPE "public"."enum_business_expenses_payment_status";
  DROP TYPE "public"."enum_financial_transactions_transaction_type";
  DROP TYPE "public"."enum_financial_transactions_financial_category";
  DROP TYPE "public"."enum_financial_transactions_source_module";
  DROP TYPE "public"."enum_financial_transactions_collection_mode";
  DROP TYPE "public"."enum_financial_transactions_payment_status";
  DROP TYPE "public"."enum_financial_settings_default_reporting_period";
  DROP TYPE "public"."enum_financial_settings_payment_collection_mode";
  DROP TYPE "public"."enum_financial_settings_revenue_recognition_policy";
  DROP TYPE "public"."enum_financial_settings_proration_policy";
  DROP TYPE "public"."enum_financial_settings_payout_config_default_payout_method";`)
}
