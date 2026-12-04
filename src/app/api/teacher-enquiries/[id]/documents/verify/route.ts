import {
  apiError,
  apiSuccess,
  handleRouteError,
  parseJsonObject,
  requireSuperAdmin,
} from '@/lib/api'
import { extractRelationId, parsePositiveIntId } from '@/lib/studentValidation'

/**
 * POST /api/teacher-enquiries/[id]/documents/verify
 * Approves or rejects an uploaded teacher KYC document (aadhaar | qualification).
 * Requires `teacher_inquiries` write access.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response

    const { id: rawId } = await context.params
    const enquiryId = parsePositiveIntId(rawId)
    if (!enquiryId) {
      return apiError('Invalid teacher enquiry ID.', 400)
    }

    const parsed = await parseJsonObject(request)
    if (!parsed.ok) return parsed.response

    const documentType = String(parsed.data.documentType || '').trim()
    const status = String(parsed.data.status || '').trim()
    const rejectionReason = String(parsed.data.rejectionReason || '').trim()

    if (documentType !== 'aadhaar' && documentType !== 'qualification') {
      return apiError("documentType must be 'aadhaar' or 'qualification'.", 400, [
        { field: 'documentType', message: "documentType must be 'aadhaar' or 'qualification'." },
      ])
    }
    if (status !== 'approved' && status !== 'rejected') {
      return apiError("status must be 'approved' or 'rejected'.", 400, [
        { field: 'status', message: "status must be 'approved' or 'rejected'." },
      ])
    }
    if (status === 'rejected' && rejectionReason.length === 0) {
      return apiError('Rejection reason is required when rejecting a document.', 400, [
        { field: 'rejectionReason', message: 'Please provide a reason for rejecting this document.' },
      ])
    }

    const enquiry = (await (auth.payload as any).findByID({
      collection: 'teacher-enquiries',
      id: enquiryId,
      depth: 0,
      disableErrors: true,
      overrideAccess: true,
    })) as Record<string, any> | null

    if (!enquiry) {
      return apiError('Teacher enquiry not found.', 404)
    }

    const fieldName = documentType === 'aadhaar' ? 'aadhaarDocument' : 'qualificationDocument'
    const docId = extractRelationId(enquiry[fieldName])
    if (!docId) {
      return apiError('Document has not been uploaded by the teacher yet.', 400, [
        { field: fieldName, message: 'No uploaded document found to verify.' },
      ])
    }

    const updatedDoc = await (auth.payload as any).update({
      collection: 'teacher-documents',
      id: docId,
      data: {
        verificationStatus: status,
        rejectionReason: status === 'rejected' ? rejectionReason.slice(0, 500) : null,
        verifiedBy: auth.user.id,
        verifiedAt: new Date().toISOString(),
      },
      overrideAccess: true,
    })

    return apiSuccess(
      {
        documentType,
        document: {
          id: updatedDoc.id,
          verificationStatus: updatedDoc.verificationStatus,
          rejectionReason: updatedDoc.rejectionReason ?? null,
          verifiedAt: updatedDoc.verifiedAt ?? null,
        },
      },
      status === 'approved' ? 'Document verified successfully.' : 'Document marked as rejected.',
    )
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to verify document.')
  }
}
