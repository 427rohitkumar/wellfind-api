import type { Payload } from 'payload'

export interface TestRecordSets {
  testStudentIds: Set<number>
  testStudentEnquiryIds: Set<number>
  testTeacherProfileIds: Set<number>
  testTeacherEnquiryIds: Set<number>
  testAllocationIds: Set<number>
}

export function extractRelId(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val
  if (typeof val === 'string' && val.trim() && Number.isFinite(Number(val))) return Number(val)
  if (val && typeof val === 'object' && 'id' in val) {
    const id = Number((val as { id: unknown }).id)
    return Number.isFinite(id) ? id : null
  }
  return null
}

/** Collects IDs of all entities tagged `isTestRecord = true` and their allocations. */
export async function getTestRecordSets(payload: Payload): Promise<TestRecordSets> {
  const [stuRes, stuEnqRes, tchRes, tchEnqRes] = await Promise.all([
    (payload as any).find({
      collection: 'students',
      where: { isTestRecord: { equals: true } },
      limit: 2000,
      depth: 0,
      overrideAccess: true,
    }),
    (payload as any).find({
      collection: 'student-enquiries',
      where: { isTestRecord: { equals: true } },
      limit: 2000,
      depth: 0,
      overrideAccess: true,
    }),
    (payload as any).find({
      collection: 'teacher-profiles',
      where: { isTestRecord: { equals: true } },
      limit: 2000,
      depth: 0,
      overrideAccess: true,
    }),
    (payload as any).find({
      collection: 'teacher-enquiries',
      where: { isTestRecord: { equals: true } },
      limit: 2000,
      depth: 0,
      overrideAccess: true,
    }),
  ])

  const testStudentIds = new Set<number>((stuRes.docs || []).map((d: any) => Number(d.id)))
  const testStudentEnquiryIds = new Set<number>((stuEnqRes.docs || []).map((d: any) => Number(d.id)))
  const testTeacherProfileIds = new Set<number>((tchRes.docs || []).map((d: any) => Number(d.id)))
  const testTeacherEnquiryIds = new Set<number>((tchEnqRes.docs || []).map((d: any) => Number(d.id)))

  const testAllocationIds = new Set<number>()
  if (testStudentIds.size > 0 || testTeacherProfileIds.size > 0) {
    const orClauses: Record<string, unknown>[] = []
    if (testStudentIds.size > 0) orClauses.push({ student: { in: Array.from(testStudentIds) } })
    if (testTeacherProfileIds.size > 0) orClauses.push({ teacher: { in: Array.from(testTeacherProfileIds) } })
    const allocRes = await (payload as any).find({
      collection: 'teacher-allocations',
      where: { or: orClauses },
      limit: 3000,
      depth: 0,
      overrideAccess: true,
    })
    for (const a of allocRes.docs || []) {
      testAllocationIds.add(Number(a.id))
    }
  }

  return {
    testStudentIds,
    testStudentEnquiryIds,
    testTeacherProfileIds,
    testTeacherEnquiryIds,
    testAllocationIds,
  }
}

export function isTestTransaction(txn: Record<string, any>, sets: TestRecordSets): boolean {
  if (txn.isTestMode === true) return true
  if (typeof txn.payment === 'object' && txn.payment !== null && txn.payment.mode === 'test') return true
  if (
    typeof txn.studentTestPayment === 'object' &&
    txn.studentTestPayment !== null &&
    txn.studentTestPayment.mode === 'test'
  ) {
    return true
  }
  if (
    typeof txn.enquiryTest === 'object' &&
    txn.enquiryTest !== null &&
    txn.enquiryTest.payment?.gatewayMode === 'test'
  ) {
    return true
  }
  const sid = extractRelId(txn.student)
  if (sid && sets.testStudentIds.has(sid)) return true
  const tid = extractRelId(txn.teacher)
  if (tid && sets.testTeacherProfileIds.has(tid)) return true
  const aid = extractRelId(txn.allocation)
  if (aid && sets.testAllocationIds.has(aid)) return true
  const eid = extractRelId(txn.enquiryTest)
  if (eid && sets.testStudentEnquiryIds.has(eid)) return true
  return false
}

export function isTestPayment(p: Record<string, any>, sets: TestRecordSets): boolean {
  if (p.mode === 'test') return true
  const teid = extractRelId(p.teacherEnquiry)
  if (teid && sets.testTeacherEnquiryIds.has(teid)) return true
  const tp = extractRelId(p.teacherProfile)
  if (tp && sets.testTeacherProfileIds.has(tp)) return true
  const sid = extractRelId(p.student)
  if (sid && sets.testStudentIds.has(sid)) return true
  const aid = extractRelId(p.allocation)
  if (aid && sets.testAllocationIds.has(aid)) return true
  return false
}
