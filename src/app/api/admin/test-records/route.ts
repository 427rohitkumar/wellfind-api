import { apiSuccess, handleRouteError, requireSuperAdmin } from '@/lib/api'
import { getTestRecordSets } from '@/services/finance/testRecordFilter'

async function deleteByIds(payload: any, collection: string, ids: number[]) {
  for (const id of ids) {
    await payload.delete({ collection, id, overrideAccess: true }).catch(() => undefined)
  }
}

/**
 * GET /api/admin/test-records
 * Returns counts of records tagged `isTestRecord = true` and their linked items.
 */
export async function GET(request: Request): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    const sets = await getTestRecordSets(auth.payload)
    return apiSuccess(
      {
        studentEnquiries: sets.testStudentEnquiryIds.size,
        students: sets.testStudentIds.size,
        teacherEnquiries: sets.testTeacherEnquiryIds.size,
        teacherProfiles: sets.testTeacherProfileIds.size,
        allocations: sets.testAllocationIds.size,
        totalTagged:
          sets.testStudentEnquiryIds.size +
          sets.testStudentIds.size +
          sets.testTeacherEnquiryIds.size +
          sets.testTeacherProfileIds.size,
      },
      'Test record counts fetched.',
    )
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to fetch test record counts.')
  }
}

/**
 * DELETE /api/admin/test-records
 * Deletes all records tagged `isTestRecord = true` and their linked allocations, tests, payments, payouts, and ledger entries.
 */
export async function DELETE(request: Request): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response

    const p = auth.payload as any
    const sets = await getTestRecordSets(auth.payload)

    const allocIds = Array.from(sets.testAllocationIds)
    const stuIds = Array.from(sets.testStudentIds)
    const stuEnqIds = Array.from(sets.testStudentEnquiryIds)
    const tchIds = Array.from(sets.testTeacherProfileIds)
    const tchEnqIds = Array.from(sets.testTeacherEnquiryIds)

    // Delete dependent financial & operational records first
    if (allocIds.length > 0 || stuIds.length > 0 || tchIds.length > 0) {
      const orFin: Record<string, unknown>[] = []
      if (allocIds.length > 0) orFin.push({ allocation: { in: allocIds } })
      if (stuIds.length > 0) orFin.push({ student: { in: stuIds } })
      if (tchIds.length > 0) orFin.push({ teacher: { in: tchIds } })

      const [txns, payouts, comms] = await Promise.all([
        p.find({ collection: 'financial-transactions', where: { or: orFin }, limit: 5000, depth: 0, overrideAccess: true }),
        p.find({ collection: 'teacher-payouts', where: { or: orFin }, limit: 5000, depth: 0, overrideAccess: true }),
        p.find({ collection: 'monthly-commission-records', where: { or: orFin }, limit: 5000, depth: 0, overrideAccess: true }),
      ])
      await deleteByIds(p, 'financial-transactions', (txns.docs || []).map((d: any) => Number(d.id)))
      await deleteByIds(p, 'teacher-payouts', (payouts.docs || []).map((d: any) => Number(d.id)))
      await deleteByIds(p, 'monthly-commission-records', (comms.docs || []).map((d: any) => Number(d.id)))
    }

    if (allocIds.length > 0 || stuIds.length > 0 || tchEnqIds.length > 0) {
      const orPay: Record<string, unknown>[] = []
      if (allocIds.length > 0) orPay.push({ allocation: { in: allocIds } })
      if (stuIds.length > 0) orPay.push({ student: { in: stuIds } })
      if (tchEnqIds.length > 0) orPay.push({ teacherEnquiry: { in: tchEnqIds } })
      const pays = await p.find({ collection: 'payments', where: { or: orPay }, limit: 5000, depth: 0, overrideAccess: true })
      await deleteByIds(p, 'payments', (pays.docs || []).map((d: any) => Number(d.id)))
    }

    if (stuEnqIds.length > 0) {
      const tests = await p.find({
        collection: 'enquiry-tests',
        where: { studentEnquiry: { in: stuEnqIds } },
        limit: 2000,
        depth: 0,
        overrideAccess: true,
      })
      await deleteByIds(p, 'enquiry-tests', (tests.docs || []).map((d: any) => Number(d.id)))
    }

    await deleteByIds(p, 'teacher-allocations', allocIds)
    await deleteByIds(p, 'students', stuIds)
    await deleteByIds(p, 'student-enquiries', stuEnqIds)
    await deleteByIds(p, 'teacher-profiles', tchIds)
    await deleteByIds(p, 'teacher-enquiries', tchEnqIds)

    return apiSuccess(
      {
        deleted: {
          allocations: allocIds.length,
          students: stuIds.length,
          studentEnquiries: stuEnqIds.length,
          teacherProfiles: tchIds.length,
          teacherEnquiries: tchEnqIds.length,
        },
      },
      'All tagged test records and linked data cleared successfully.',
    )
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to clear test records.')
  }
}
