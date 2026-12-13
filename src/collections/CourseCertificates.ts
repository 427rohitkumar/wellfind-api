import type { CollectionConfig } from 'payload'
import { canRead } from '@/lib/permissions'

/**
 * Course completion certificates issued by Wellfind Academic. The upload is the stored PDF.
 * Written only by `services/certificateService.ts` (overrideAccess): no direct REST create, edit or delete,
 * so an issued certificate can only be revoked, never altered or removed.
 */
export const CourseCertificates: CollectionConfig = {
  slug: 'course-certificates',
  admin: { useAsTitle: 'certificateId', defaultColumns: ['certificateId', 'studentName', 'courseName', 'status'] },
  access: {
    read: ({ req: { user } }) => canRead(user, 'courses'),
    create: () => false,
    update: () => false,
    delete: () => false,
  },
  upload: { filesRequiredOnCreate: false, mimeTypes: ['application/pdf'] },
  fields: [
    { name: 'certificateId', type: 'text', required: true, unique: true, index: true, maxLength: 40 },
    /** Enrollment id while the certificate is valid, empty once revoked. Unique: one valid certificate per enrollment. */
    { name: 'activeKey', type: 'text', unique: true, index: true, maxLength: 40 },
    { name: 'enrollment', type: 'relationship', relationTo: 'course-enrollments' as any, index: true },
    { name: 'course', type: 'relationship', relationTo: 'skill-courses' as any, index: true },
    { name: 'student', type: 'relationship', relationTo: 'users', index: true },
    // Snapshots: what is printed on the certificate never changes when the course or student is edited.
    { name: 'studentName', type: 'text', required: true, index: true, maxLength: 80 },
    { name: 'courseName', type: 'text', required: true, index: true, maxLength: 160 },
    { name: 'completionDate', type: 'date', required: true },
    { name: 'issueDate', type: 'date', required: true, index: true },
    { name: 'signatoryName', type: 'text', required: true, maxLength: 80 },
    { name: 'signatoryDesignation', type: 'text', required: true, maxLength: 80 },
    { name: 'verificationUrl', type: 'text', required: true, maxLength: 300 },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'valid',
      options: [
        { label: 'Valid', value: 'valid' },
        { label: 'Revoked', value: 'revoked' },
      ],
      index: true,
    },
    { name: 'issuedBy', type: 'relationship', relationTo: 'users' },
    { name: 'revokedBy', type: 'relationship', relationTo: 'users' },
    { name: 'revokedAt', type: 'date' },
    { name: 'revocationReason', type: 'textarea', maxLength: 500 },
    { name: 'history', type: 'json' },
  ],
}
