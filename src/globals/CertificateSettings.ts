import type { GlobalConfig } from 'payload'
import { canRead, canWrite } from '@/lib/permissions'

/** Authorised signatory printed on new certificates. Already issued certificates keep their own copy. */
export const CertificateSettings: GlobalConfig = {
  slug: 'certificate-settings',
  access: {
    read: ({ req: { user } }) => canRead(user, 'courses'),
    update: ({ req: { user } }) => canWrite(user, 'courses'),
  },
  fields: [
    { name: 'signatoryName', type: 'text', maxLength: 80 },
    { name: 'signatoryDesignation', type: 'text', maxLength: 80 },
  ],
}
