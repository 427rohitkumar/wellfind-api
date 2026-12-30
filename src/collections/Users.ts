import type { CollectionConfig } from 'payload'
import { ValidationError } from 'payload'
import { isValidPhoneNumber, normalizePhoneNumber } from './StudentEnquiries'
import { isSuperAdminRole } from '@/lib/auth'

export const Users: CollectionConfig = {
  slug: 'users',
  admin: {
    useAsTitle: 'email',
  },
  auth: {
    tokenExpiration: 60 * 60 * 24 * 30, // 30 days (Payload default 7200s = 2h expired sessions prematurely)
  },
  hooks: {
    beforeValidate: [
      async ({ data, originalDoc, operation, req }) => {
        if ((operation !== 'create' && operation !== 'update') || typeof data?.phone !== 'string') {
          return data
        }
        const trimmed = data.phone.trim()
        if (!trimmed) {
          data.phone = null
          return data
        }
        if (isValidPhoneNumber(trimmed)) {
          data.phone = normalizePhoneNumber(trimmed)
        } else {
          data.phone = trimmed
        }
        if (data.phone.startsWith('deleted')) return data

        const digits = data.phone.replace(/\D/g, '')
        const tail10 = digits.length >= 10 ? digits.slice(-10) : digits
        const existing = await req.payload.find({
          collection: 'users',
          where: {
            and: [
              ...(originalDoc?.id ? [{ id: { not_equals: originalDoc.id } }] : []),
              {
                or: [
                  { phone: { equals: data.phone } },
                  ...(tail10.length === 10 ? [{ phone: { like: tail10 } }] : []),
                ],
              },
            ],
          },
          limit: 1,
          depth: 0,
          overrideAccess: true,
          req,
        })
        if (existing.docs.length > 0) {
          throw new ValidationError({
            collection: 'users',
            errors: [{ message: 'A user with this phone number already exists.', path: 'phone' }],
          })
        }
        return data
      },
    ],
    // Notifications and devices belong to the user (NOT NULL FKs): remove them so an account can still be deleted.
    beforeDelete: [
      async ({ id, req }) => {
        for (const collection of ['notifications', 'user-devices'] as const) {
          await (req.payload as any).delete({ collection, where: { user: { equals: id } }, overrideAccess: true, req })
        }
      },
    ],
    afterChange: [
      // Welcome mail for new accounts and a notice when an account is blocked, suspended or restored.
      async ({ operation, previousDoc, doc, req }) => {
        if ((req as any)?.context?.skipAccountMail) return
        try {
          const { notifyAccountCreated, notifyAccountStatusChange } = await import('@/services/mailNotifications')
          if (operation === 'create') {
            await notifyAccountCreated(req.payload, doc)
          } else if (operation === 'update') {
            await notifyAccountStatusChange(req.payload, doc, previousDoc?.status)
            const { pushAccountStatus } = await import('@/services/pushEvents')
            pushAccountStatus(req.payload, doc, previousDoc?.status)
          }
        } catch {
          /* mail problems must never fail the request */
        }
      },
    ],
    afterLogin: [
      async ({ user }) => {
        if (user && (user.status === 'blocked' || user.status === 'suspended')) {
          throw new Error('Account is blocked or suspended.')
        }
        return user
      },
    ],
  },
  access: {
    read: ({ req: { user } }) => {
      // super_admin can read all user accounts
      if (user && user.role === 'super_admin') {
        return true
      }
      // Authenticated users can read their own profile
      if (user) {
        return { id: { equals: user.id } }
      }
      return false
    },
    create: ({ req: { user } }) => {
      // Only super_admin can create users
      return Boolean(user && user.role === 'super_admin')
    },
    update: ({ req: { user } }) => {
      // super_admin can update any user; teachers can update only their own non-protected fields
      if (user && user.role === 'super_admin') {
        return true
      }
      if (user) {
        return { id: { equals: user.id } }
      }
      return false
    },
    delete: ({ req: { user } }) => {
      // Only super_admin can delete users
      return Boolean(user && user.role === 'super_admin')
    },
  },
  fields: [
    // Email added by default by Payload auth
    {
      name: 'role',
      type: 'select',
      options: [
        'super_admin',
        'assessment_manager',
        'course_manager',
        'content_manager',
        'operations_manager',
        'student_counselor',
        'teacher_coordinator',
        'finance_manager',
        'marketing_analyst',
        'support_executive',
        'teacher',
        'student',
      ],
      defaultValue: 'teacher',
      required: true,
      admin: {
        description: 'Primary active role within the system.',
      },
    },
    {
      name: 'roles',
      type: 'select',
      hasMany: true,
      options: [
        'super_admin',
        'assessment_manager',
        'course_manager',
        'content_manager',
        'operations_manager',
        'student_counselor',
        'teacher_coordinator',
        'finance_manager',
        'marketing_analyst',
        'support_executive',
        'teacher',
        'student',
      ],
      admin: {
        description: 'Multi-role assignment. User can switch between these assigned roles.',
      },
    },
    {
      name: 'contentClasses',
      type: 'select',
      hasMany: true,
      options: [
        'Nursery',
        'LKG',
        'UKG',
        'Class 1',
        'Class 2',
        'Class 3',
        'Class 4',
        'Class 5',
        'Class 6',
        'Class 7',
        'Class 8',
        'Class 9',
        'Class 10',
      ],
      access: {
        create: ({ req: { user } }) => isSuperAdminRole(user as any),
        update: ({ req: { user } }) => isSuperAdminRole(user as any),
      },
      admin: {
        description: 'Optional class allocation for Content Managers. Empty = all classes.',
      },
    },
    { name: 'fullName', type: 'text', maxLength: 100 },
    { name: 'phone', type: 'text', maxLength: 20 },
    {
      name: 'gender',
      type: 'select',
      options: ['male', 'female', 'other'],
    },
    {
      name: 'avatar',
      type: 'text',
      admin: { description: 'Profile photo URL (set through POST /api/uploads).' },
    },
    {
      name: 'status',
      type: 'select',
      options: ['active', 'blocked', 'suspended'],
      defaultValue: 'active',
      required: true,
      admin: {
        description:
          'Account status. Blocked and suspended accounts cannot authenticate. Blocked is admin-initiated; suspended is temporary/security-related.',
      },
    },
    {
      name: 'deletedAt',
      type: 'date',
      admin: { readOnly: true, description: 'Set when the account was deleted (data anonymised). Such accounts can never sign in again.' },
    },
    // OTP password-reset fields (hashed, never plaintext)
    {
      name: 'mpinHash',
      type: 'text',
      admin: {
        hidden: true,
      },
    },
    {
      name: 'googleId',
      type: 'text',
      index: true,
      admin: {
        hidden: true,
      },
    },
    {
      name: 'authProvider',
      type: 'select',
      options: ['phone', 'email', 'google'],
      admin: {
        hidden: true,
      },
    },
    {
      name: 'otpHash',
      type: 'text',
      admin: {
        hidden: true,
      },
    },
    {
      name: 'otpExpiresAt',
      type: 'date',
      admin: {
        hidden: true,
      },
    },
    {
      name: 'otpAttempts',
      type: 'number',
      defaultValue: 0,
      admin: {
        hidden: true,
      },
    },
    {
      name: 'otpLastSentAt',
      type: 'date',
      admin: {
        hidden: true,
      },
    },
    // Reset authorization (one-time, short-lived, issued after OTP verification)
    {
      name: 'resetAuthToken',
      type: 'text',
      admin: {
        hidden: true,
      },
    },
    {
      name: 'resetAuthExpiresAt',
      type: 'date',
      admin: {
        hidden: true,
      },
    },
    {
      name: 'resetAuthUsed',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        hidden: true,
      },
    },
  ],
}
