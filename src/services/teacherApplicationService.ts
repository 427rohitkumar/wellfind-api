import type { Payload } from 'payload'
import type { AuthUserRecord } from '@/lib/api'
import { userHasRole } from '@/lib/auth'
import { extractRelationId } from '@/lib/studentValidation'
import { ServiceError } from '@/services/studentService'
import { gatewayInfo, listOwnPayments } from '@/services/paymentQueries'
import { registrationState } from '@/services/registrationRenewal'
import {
  isAllowedDocumentMimeType,
  MAX_DOCUMENT_SIZE_BYTES,
} from '@/collections/TeacherEnquiries'

/** Stages a teacher sees, in order. `payment` sits between shortlisting and approval. */
export const APPLICATION_STEPS = ['under_review', 'shortlisted', 'payment', 'approved'] as const

const PAYMENT_STATUSES = ['shortlisted', 'evaluation_completed']
const LOCATION_ELIGIBLE_STATUSES = ['shortlisted', 'evaluation_completed', 'approved']
export const REGISTRATION_FEE_INR = 1000

export const teacherPaymentMethods = ['upi', 'bank_transfer', 'other'] as const

export function hasLockedBaseLocation(enquiry: Record<string, any>): boolean {
  const loc = (enquiry.baseLocation ?? {}) as Record<string, any>
  return (
    Boolean(loc.locked) &&
    typeof loc.latitude === 'number' &&
    Number.isFinite(loc.latitude) &&
    typeof loc.longitude === 'number' &&
    Number.isFinite(loc.longitude)
  )
}

function serializeBaseLocation(enquiry: Record<string, any>) {
  const status = String(enquiry.applicationStatus || 'new')
  const loc = (enquiry.baseLocation ?? {}) as Record<string, any>
  const updateReq = (loc.updateRequest ?? {}) as Record<string, any>
  const reqStatus = String(updateReq.status || 'none')
  const isSet = hasLockedBaseLocation(enquiry)
  const eligible = LOCATION_ELIGIBLE_STATUSES.includes(status)
  return {
    isSet,
    canEdit: eligible && (!loc.locked || reqStatus === 'approved'),
    latitude: typeof loc.latitude === 'number' ? loc.latitude : null,
    longitude: typeof loc.longitude === 'number' ? loc.longitude : null,
    address: loc.address ?? null,
    serviceRadiusKm: typeof loc.serviceRadiusKm === 'number' ? loc.serviceRadiusKm : null,
    locked: Boolean(loc.locked),
    capturedAt: loc.capturedAt ?? null,
    updateRequest: {
      status: reqStatus,
      reason: updateReq.reason ?? null,
      requestedAt: updateReq.requestedAt ?? null,
      reviewedAt: updateReq.reviewedAt ?? null,
      adminNote: updateReq.adminNote ?? null,
    },
  }
}

/** Finds the application belonging to a logged-in teacher (by login link, or via their profile). */
export async function findOwnApplication(
  payload: Payload,
  user: AuthUserRecord,
): Promise<Record<string, any>> {
  if (!userHasRole(user, 'teacher')) {
    throw new ServiceError('This area is for teacher accounts only.', 403)
  }

  const direct = await (payload as any).find({
    collection: 'teacher-enquiries',
    where: { teacherUser: { equals: user.id } },
    limit: 1,
    depth: 1,
    overrideAccess: true,
  })
  if (direct.docs[0]) {
    await claimDocuments(payload, direct.docs[0], user.id)
    return direct.docs[0]
  }

  // Teachers approved before the login link existed: go through their profile.
  const profile = await (payload as any).find({
    collection: 'teacher-profiles',
    where: { user: { equals: user.id } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const enquiryId = extractRelationId(profile.docs[0]?.teacherEnquiry)
  if (enquiryId) {
    const doc = await (payload as any).findByID({
      collection: 'teacher-enquiries',
      id: enquiryId,
      depth: 1,
      disableErrors: true,
      overrideAccess: true,
    })
    if (doc) {
      await claimDocuments(payload, doc, user.id)
      return doc
    }
  }
  throw new ServiceError('No teacher application is linked to this account.', 404)
}

/** Documents sent with the public application form have no owner yet: give them to the teacher so they can open them. */
async function claimDocuments(payload: Payload, enquiry: Record<string, any>, userId: number) {
  for (const key of ['aadhaarDocument', 'qualificationDocument']) {
    const d = enquiry[key]
    if (d && typeof d === 'object' && !d.owner) {
      await (payload as any).update({ collection: 'teacher-documents', id: d.id, data: { owner: userId }, overrideAccess: true }).catch(() => undefined)
      d.owner = userId
    }
  }
}

function paymentInstructions() {
  const upiId = process.env.REGISTRATION_FEE_UPI_ID?.trim() || null
  const payeeName = process.env.REGISTRATION_FEE_PAYEE_NAME?.trim() || 'Wellfind Academic'
  const upiLink = upiId
    ? `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(payeeName)}&am=${REGISTRATION_FEE_INR}&cu=INR&tn=${encodeURIComponent('Teacher registration fee')}`
    : null
  return { upiId, payeeName, upiLink, amount: REGISTRATION_FEE_INR, currency: 'INR' }
}

function serializeDocument(value: unknown) {
  if (value && typeof value === 'object') {
    const d = value as Record<string, any>
    return {
      uploaded: true,
      id: d.id ?? null,
      url: d.url ?? null,
      fileName: d.alt || d.filename || 'Document',
      uploadedAt: d.createdAt ?? null,
      mimeType: d.mimeType ?? null,
      verificationStatus: d.verificationStatus || 'pending',
      rejectionReason: d.rejectionReason ?? null,
      verifiedAt: d.verifiedAt ?? null,
    }
  }
  return {
    uploaded: Boolean(value),
    id: null,
    url: null,
    fileName: null,
    uploadedAt: null,
    mimeType: null,
    verificationStatus: 'pending',
    rejectionReason: null,
    verifiedAt: null,
  }
}

export async function serializeOwnApplication(payload: Payload, enquiry: Record<string, any>) {
  const status = String(enquiry.applicationStatus || 'new')
  const fee = (enquiry.registrationFee ?? {}) as Record<string, any>
  const feeStatus = String(fee.status || 'pending')

  const history = await (payload as any).find({
    collection: 'enquiry-audit-log',
    where: {
      and: [{ enquiryType: { equals: 'teacher' } }, { teacherEnquiry: { equals: enquiry.id } }],
    },
    sort: 'changedAt',
    limit: 50,
    depth: 0,
    overrideAccess: true,
  })

  return {
    id: enquiry.id,
    fullName: enquiry.fullName,
    email: enquiry.email ?? null,
    mobileNumber: enquiry.mobileNumber,
    primarySubject: enquiry.primarySubject,
    classLevel: enquiry.classLevel,
    teachingLocality: enquiry.teachingLocality,
    highestQualification: enquiry.highestQualification,
    submittedAt: enquiry.createdAt,
    status,
    approved: status === 'approved',
    rejected: status === 'rejected',
    registrationFee: {
      status: feeStatus,
      amount: typeof fee.amount === 'number' ? fee.amount : REGISTRATION_FEE_INR,
      currency: 'INR',
      paymentMethod: fee.paymentMethod ?? null,
      transactionRef: fee.transactionRef ?? null,
      submittedAt: fee.submittedAt ?? null,
      paidAt: feeStatus === 'paid' ? fee.paymentDate ?? null : null,
      recoveryMode: fee.recoveryMode ?? 'none',
      isTestModePayment: Boolean(fee.isTestModePayment),
      deductedAmount: typeof fee.deductedAmount === 'number' ? fee.deductedAmount : 0,
      deductedAt: fee.deductedAt ?? null,
      remainingToDeduct:
        ((feeStatus === 'waived' && fee.recoveryMode === 'deduct_from_first_payout') ||
          Boolean(fee.isTestModePayment)) &&
        (typeof fee.deductedAmount === 'number' ? fee.deductedAmount : 0) === 0
          ? Math.max(
              0,
              (typeof fee.amount === 'number' ? fee.amount : REGISTRATION_FEE_INR) -
                (typeof fee.deductedAmount === 'number' ? fee.deductedAmount : 0),
            )
          : 0,
    },
    payments: await listOwnPayments(payload, enquiry.id),
    registration: registrationState(enquiry),
    payment: {
      online: gatewayInfo(),
      renewal: registrationState(enquiry).canRenew,
      canPay:
        (PAYMENT_STATUSES.includes(status) &&
          hasLockedBaseLocation(enquiry) &&
          (feeStatus === 'pending' || feeStatus === 'submitted')) ||
        registrationState(enquiry).canRenew,
      instructions: paymentInstructions(),
    },
    baseLocation: serializeBaseLocation(enquiry),
    documents: {
      // Documents are a separate part from the registration payment: they can be added or replaced at any stage.
      canUpload: true,
      aadhaar: serializeDocument(enquiry.aadhaarDocument),
      qualification: serializeDocument(enquiry.qualificationDocument),
    },
    history: (history.docs as Record<string, any>[]).map((h) => ({
      from: h.previousStatus ?? null,
      to: h.newStatus,
      at: h.changedAt,
    })),
    hasProfile: Boolean(extractRelationId(enquiry.teacherProfile)),
  }
}

/** Uploads/replaces the teacher's own KYC documents (Aadhaar and/or qualification certificate). */
export async function uploadOwnDocuments(
  payload: Payload,
  user: AuthUserRecord,
  formData: FormData,
) {
  const enquiry = await findOwnApplication(payload, user)
  const fields = ['aadhaarDocument', 'qualificationDocument'] as const
  const files: { field: (typeof fields)[number]; file: File }[] = []
  for (const field of fields) {
    const value = formData.get(field)
    if (value instanceof File && value.size > 0) files.push({ field, file: value })
  }
  if (files.length === 0) {
    throw new ServiceError('Choose at least one document to upload.', 400, [
      { field: 'aadhaarDocument', message: 'No file received.' },
    ])
  }

  const data: Record<string, unknown> = {}
  const replaced: number[] = []
  for (const { field, file } of files) {
    if (!isAllowedDocumentMimeType(file.type)) {
      throw new ServiceError('Only PDF, JPG and PNG files are allowed.', 400, [
        { field, message: 'Allowed types: PDF, JPG, PNG.' },
      ])
    }
    if (file.size > MAX_DOCUMENT_SIZE_BYTES) {
      throw new ServiceError('Each file must be 5 MB or smaller.', 400, [
        { field, message: 'Maximum size is 5 MB.' },
      ])
    }
    const buffer = Buffer.from(await file.arrayBuffer())
    const created = await (payload as any).create({
      collection: 'teacher-documents',
      data: { alt: file.name, owner: user.id },
      file: { data: buffer, name: file.name, mimetype: file.type, size: buffer.length },
    })
    data[field] = created.id
    const old = extractRelationId(enquiry[field])
    if (typeof old === 'number') replaced.push(old)
  }

  await (payload as any).update({
    collection: 'teacher-enquiries',
    id: enquiry.id,
    data,
    overrideAccess: true,
  })
  // Remove superseded files so they do not pile up as orphans.
  for (const id of replaced) {
    await (payload as any)
      .delete({ collection: 'teacher-documents', id, overrideAccess: true })
      .catch(() => undefined)
  }

  const fresh = await (payload as any).findByID({
    collection: 'teacher-enquiries',
    id: enquiry.id,
    depth: 1,
    overrideAccess: true,
  })
  return serializeOwnApplication(payload, fresh)
}

/**
 * Teacher reports that the registration fee has been paid. The fee moves to `submitted`
 * and an administrator verifies it and marks it paid.
 */
export async function submitOwnPayment(
  payload: Payload,
  user: AuthUserRecord,
  body: Record<string, unknown>,
) {
  const enquiry = await findOwnApplication(payload, user)
  const status = String(enquiry.applicationStatus || 'new')
  const fee = (enquiry.registrationFee ?? {}) as Record<string, any>
  const feeStatus = String(fee.status || 'pending')

  if (!PAYMENT_STATUSES.includes(status)) {
    throw new ServiceError('Payment opens once your application is shortlisted.', 409, [
      { field: 'applicationStatus', message: 'Application is not shortlisted yet.' },
    ])
  }
  if (!hasLockedBaseLocation(enquiry)) {
    throw new ServiceError(
      'Please set and lock your current base location before submitting the registration payment.',
      409,
      [{ field: 'baseLocation', message: 'Base location is required before payment.' }],
    )
  }
  if (feeStatus === 'paid' || feeStatus === 'waived') {
    throw new ServiceError('The registration fee is already settled.', 409)
  }

  const method = body.method
  if (typeof method !== 'string' || !(teacherPaymentMethods as readonly string[]).includes(method)) {
    throw new ServiceError('Choose a payment method.', 400, [
      { field: 'method', message: `Use one of: ${teacherPaymentMethods.join(', ')}.` },
    ])
  }
  const ref = typeof body.transactionRef === 'string' ? body.transactionRef.trim() : ''
  if (ref.length < 4 || ref.length > 100) {
    throw new ServiceError('Enter the transaction / UTR reference (4-100 characters).', 400, [
      { field: 'transactionRef', message: 'Reference must be 4-100 characters.' },
    ])
  }

  await (payload as any).update({
    collection: 'teacher-enquiries',
    id: enquiry.id,
    data: {
      registrationFee: {
        ...fee,
        status: 'submitted',
        amount: typeof fee.amount === 'number' ? fee.amount : REGISTRATION_FEE_INR,
        paymentMethod: method,
        transactionRef: ref,
        submittedAt: new Date().toISOString(),
      },
    },
    overrideAccess: true,
  })

  const fresh = await (payload as any).findByID({
    collection: 'teacher-enquiries',
    id: enquiry.id,
    depth: 1,
    overrideAccess: true,
  })
  return serializeOwnApplication(payload, fresh)
}

/**
 * Captures and locks the teacher's current base location + service radius.
 * Allowed once shortlisted (or later) when unlocked or when an update request is approved.
 */
export async function saveOwnBaseLocation(
  payload: Payload,
  user: AuthUserRecord,
  body: Record<string, unknown>,
) {
  const enquiry = await findOwnApplication(payload, user)
  const status = String(enquiry.applicationStatus || 'new')
  if (!LOCATION_ELIGIBLE_STATUSES.includes(status)) {
    throw new ServiceError('Location setup opens once your application is shortlisted.', 409, [
      { field: 'applicationStatus', message: 'Application is not shortlisted yet.' },
    ])
  }

  const loc = (enquiry.baseLocation ?? {}) as Record<string, any>
  const updateReq = (loc.updateRequest ?? {}) as Record<string, any>
  if (loc.locked && updateReq.status !== 'approved') {
    throw new ServiceError(
      'Your location is locked. Please submit an update request with a reason for admin approval.',
      409,
      [{ field: 'baseLocation', message: 'Location is locked.' }],
    )
  }

  const lat = Number(body.latitude)
  const lng = Number(body.longitude)
  const radius = Number(body.serviceRadiusKm)
  const address = typeof body.address === 'string' ? body.address.trim() : ''

  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    throw new ServiceError('Valid latitude (-90 to 90) is required.', 400, [
      { field: 'latitude', message: 'Invalid latitude.' },
    ])
  }
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
    throw new ServiceError('Valid longitude (-180 to 180) is required.', 400, [
      { field: 'longitude', message: 'Invalid longitude.' },
    ])
  }
  if (!Number.isFinite(radius) || radius < 1 || radius > 50) {
    throw new ServiceError('Service radius must be between 1 and 50 km.', 400, [
      { field: 'serviceRadiusKm', message: 'Choose a radius between 1 and 50 km.' },
    ])
  }
  if (address.length > 500) {
    throw new ServiceError('Address/landmark must be 500 characters or fewer.', 400, [
      { field: 'address', message: 'Address is too long.' },
    ])
  }

  const nowIso = new Date().toISOString()
  await (payload as any).update({
    collection: 'teacher-enquiries',
    id: enquiry.id,
    data: {
      baseLocation: {
        ...loc,
        latitude: Number(lat.toFixed(6)),
        longitude: Number(lng.toFixed(6)),
        address: address || null,
        serviceRadiusKm: Math.round(radius),
        locked: true,
        capturedAt: nowIso,
        updateRequest: {
          ...updateReq,
          status: 'none',
        },
      },
    },
    overrideAccess: true,
  })

  // Keep linked TeacherProfile in sync when an approved teacher updates their location.
  const profileId = extractRelationId(enquiry.teacherProfile)
  if (profileId) {
    await (payload as any)
      .update({
        collection: 'teacher-profiles',
        id: profileId,
        data: {
          latitude: Number(lat.toFixed(6)),
          longitude: Number(lng.toFixed(6)),
          locationAddress: address || null,
          serviceRadiusKm: Math.round(radius),
        },
        overrideAccess: true,
      })
      .catch(() => undefined)
  }

  const fresh = await (payload as any).findByID({
    collection: 'teacher-enquiries',
    id: enquiry.id,
    depth: 1,
    overrideAccess: true,
  })
  return serializeOwnApplication(payload, fresh)
}

/** Submits a teacher request (with reason) to unlock and update their locked base location. */
export async function requestOwnLocationUpdate(
  payload: Payload,
  user: AuthUserRecord,
  body: Record<string, unknown>,
) {
  const enquiry = await findOwnApplication(payload, user)
  const loc = (enquiry.baseLocation ?? {}) as Record<string, any>
  const updateReq = (loc.updateRequest ?? {}) as Record<string, any>

  if (!loc.locked) {
    throw new ServiceError('Your location is already unlocked — you can save it directly.', 409)
  }
  if (updateReq.status === 'pending') {
    throw new ServiceError('A location update request is already pending admin approval.', 409)
  }
  if (updateReq.status === 'approved') {
    throw new ServiceError('Your update request is already approved — you can update your location now.', 409)
  }

  const reason = typeof body.reason === 'string' ? body.reason.trim() : ''
  if (reason.length < 10 || reason.length > 1000) {
    throw new ServiceError('Please provide a clear reason (10–1000 characters).', 400, [
      { field: 'reason', message: 'Reason must be 10–1000 characters.' },
    ])
  }

  await (payload as any).update({
    collection: 'teacher-enquiries',
    id: enquiry.id,
    data: {
      baseLocation: {
        ...loc,
        updateRequest: {
          status: 'pending',
          reason,
          requestedAt: new Date().toISOString(),
          reviewedAt: null,
          reviewedBy: null,
          adminNote: null,
        },
      },
    },
    overrideAccess: true,
  })

  const fresh = await (payload as any).findByID({
    collection: 'teacher-enquiries',
    id: enquiry.id,
    depth: 1,
    overrideAccess: true,
  })
  return serializeOwnApplication(payload, fresh)
}

/** Admin approves or rejects a teacher's pending location update request. */
export async function reviewLocationUpdateRequest(
  payload: Payload,
  enquiryId: number,
  adminUser: AuthUserRecord,
  body: Record<string, unknown>,
) {
  const decision = String(body.decision || '').trim()
  if (decision !== 'approved' && decision !== 'rejected') {
    throw new ServiceError("Decision must be 'approved' or 'rejected'.", 400, [
      { field: 'decision', message: "Use 'approved' or 'rejected'." },
    ])
  }
  const adminNote = typeof body.adminNote === 'string' ? body.adminNote.trim().slice(0, 500) : ''

  const enquiry = (await (payload as any).findByID({
    collection: 'teacher-enquiries',
    id: enquiryId,
    depth: 0,
    disableErrors: true,
    overrideAccess: true,
  })) as Record<string, any> | null
  if (!enquiry) {
    throw new ServiceError('Teacher application not found.', 404)
  }

  const loc = (enquiry.baseLocation ?? {}) as Record<string, any>
  const updateReq = (loc.updateRequest ?? {}) as Record<string, any>
  if (updateReq.status !== 'pending') {
    throw new ServiceError('No pending location update request for this teacher.', 409)
  }

  const updated = await (payload as any).update({
    collection: 'teacher-enquiries',
    id: enquiryId,
    data: {
      baseLocation: {
        ...loc,
        locked: decision === 'approved' ? false : Boolean(loc.locked),
        updateRequest: {
          ...updateReq,
          status: decision,
          reviewedAt: new Date().toISOString(),
          reviewedBy: adminUser.id,
          adminNote: adminNote || null,
        },
      },
    },
    overrideAccess: true,
  })
  return updated
}
