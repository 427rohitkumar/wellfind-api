import type { GlobalConfig } from 'payload'
import { canRead, canWrite } from '@/lib/permissions'

export const DEFAULT_EXPENSE_CATEGORIES = [
  {
    category: 'Infrastructure',
    subcategories: ['VPS / Server', 'Database Hosting', 'Domain', 'SSL', 'Cloud Storage', 'CDN', 'Backup'],
  },
  {
    category: 'Application',
    subcategories: [
      'Third-party APIs',
      'Email Services',
      'SMS Services',
      'Payment Gateway Charges',
      'Software Subscriptions',
      'Developer Tools',
      'Other Application Costs',
    ],
  },
  {
    category: 'Marketing',
    subcategories: [
      'Google Ads',
      'Meta Ads',
      'Social Media Marketing',
      'Influencer Marketing',
      'Offline Marketing',
      'Content Creation',
      'Promotional Campaigns',
    ],
  },
  {
    category: 'Operations',
    subcategories: [
      'Employee Salaries',
      'Administrative Expenses',
      'Office Expenses',
      'Internet',
      'Electricity',
      'Travel',
      'Customer Support',
      'Other Operational Costs',
    ],
  },
  {
    category: 'Business',
    subcategories: ['Legal', 'Accounting', 'Consultancy', 'Miscellaneous'],
  },
] as const

export const FinancialSettings: GlobalConfig = {
  slug: 'financial-settings',
  label: 'Financial Settings',
  access: {
    read: ({ req: { user } }) => canRead(user, 'business_finance'),
    update: ({ req: { user } }) => canWrite(user, 'business_finance'),
  },
  fields: [
    // Commission policy
    { name: 'minCommissionPercent', type: 'number', required: true, defaultValue: 5, min: 0, max: 100 },
    { name: 'maxCommissionPercent', type: 'number', required: true, defaultValue: 25, min: 0, max: 100 },
    { name: 'defaultCommissionPercent', type: 'number', required: true, defaultValue: 15, min: 0, max: 100 },
    { name: 'allowCommissionOverride', type: 'checkbox', defaultValue: true },

    // Assessment pricing & tester shares (historical rates are snapshotted per transaction)
    { name: 'physicalAssessmentFee', type: 'number', required: true, defaultValue: 99, min: 0 },
    { name: 'onlineAssessmentFee', type: 'number', required: true, defaultValue: 49, min: 0 },
    { name: 'physicalTesterSharePercent', type: 'number', required: true, defaultValue: 80, min: 0, max: 100 },
    { name: 'onlineTesterSharePercent', type: 'number', required: true, defaultValue: 20, min: 0, max: 100 },

    // Accounting & locale
    { name: 'currency', type: 'text', required: true, defaultValue: 'INR', maxLength: 10 },
    { name: 'currencySymbol', type: 'text', required: true, defaultValue: '₹', maxLength: 5 },
    { name: 'timezone', type: 'text', required: true, defaultValue: 'Asia/Kolkata', maxLength: 60 },
    { name: 'financialYearStartMonth', type: 'number', required: true, defaultValue: 4, min: 1, max: 12 },
    {
      name: 'defaultReportingPeriod',
      type: 'select',
      options: [
        'today',
        'yesterday',
        'last_7_days',
        'last_30_days',
        'this_month',
        'last_month',
        'this_quarter',
        'this_year',
      ],
      defaultValue: 'this_month',
      required: true,
    },
    {
      name: 'paymentCollectionMode',
      type: 'select',
      options: ['platform', 'direct_to_teacher', 'hybrid'],
      defaultValue: 'hybrid',
      required: true,
    },
    {
      name: 'revenueRecognitionPolicy',
      type: 'select',
      options: ['accrual_on_active', 'cash_on_collection'],
      defaultValue: 'accrual_on_active',
      required: true,
    },
    {
      name: 'prorationPolicy',
      type: 'select',
      options: ['anniversary_date', 'calendar_days', 'exact_30_days', 'calendar_full_carryforward', 'no_proration'],
      defaultValue: 'anniversary_date',
      required: true,
    },

    // Payout configuration
    {
      name: 'payoutConfig',
      type: 'group',
      fields: [
        {
          name: 'defaultPayoutMethod',
          type: 'select',
          options: ['upi', 'bank_transfer', 'razorpay'],
          defaultValue: 'upi',
        },
        { name: 'payoutDayOfMonth', type: 'number', defaultValue: 5, min: 1, max: 28 },
        { name: 'autoGenerateMonthlyRecords', type: 'checkbox', defaultValue: true },
      ],
    },

    // Configurable expense categories
    {
      name: 'customExpenseCategories',
      type: 'json',
      defaultValue: DEFAULT_EXPENSE_CATEGORIES,
    },

    // Future revenue sources (inactive until operational)
    {
      name: 'futureRevenueSources',
      type: 'group',
      fields: [
        { name: 'onlineCoursesEnabled', type: 'checkbox', defaultValue: false },
        { name: 'educationalContentEnabled', type: 'checkbox', defaultValue: false },
        { name: 'googleAdsenseEnabled', type: 'checkbox', defaultValue: false },
        { name: 'futureAcademicServicesEnabled', type: 'checkbox', defaultValue: false },
      ],
    },
  ],
}
