import { getPayload } from 'payload'
import config from '@/payload.config'
import { notifyUsers } from '@/services/notificationService'
import {
  annotateTestTrends,
  computeGradeAndFlag,
  computeWeakTopics,
  istDateKey,
  requireSmartTrackingActiveAsync,
  verifyDemoRequestAccess,
} from '@/services/smartTrackingService'

export async function GET(
  request: Request,
  context: { params: Promise<{ demoRequestId: string }> },
): Promise<Response> {
  const { demoRequestId } = await context.params
  const payload = await getPayload({ config })
  const { user } = await payload.auth({ headers: request.headers })
  const access = await verifyDemoRequestAccess(payload, demoRequestId, user)
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status })

  const res = await (payload as any).find({
    collection: 'tuition-tests',
    where: { demoRequest: { equals: Number(access.data.demoRequest.id) } },
    sort: '-testDate',
    limit: 100,
    depth: 0,
    overrideAccess: true,
  })
  const tests = annotateTestTrends(res.docs ?? [])
  return Response.json({ tests, weakTopics: computeWeakTopics(tests) })
}

export async function POST(
  request: Request,
  context: { params: Promise<{ demoRequestId: string }> },
): Promise<Response> {
  try {
    const { demoRequestId } = await context.params
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    const access = await verifyDemoRequestAccess(payload, demoRequestId, user)
    if (!access.ok) return Response.json({ error: access.error }, { status: access.status })

    const { demoRequest, role, teacherUserId, parentUserId, teacherProfile } = access.data
    const gate = await requireSmartTrackingActiveAsync(payload, access.data)
    if (gate) return gate
    if (role !== 'teacher' && role !== 'admin') {
      return Response.json({ error: 'Only the tutor can log test marks.' }, { status: 403 })
    }

    const body = (await request.json().catch(() => ({}))) as {
      title?: string
      subject?: string
      chapterTitle?: string
      testType?: 'weekly' | 'monthly' | 'chapter' | 'mock'
      testDate?: string
      marksObtained?: number
      maxMarks?: number
      teacherRemarks?: string
    }

    const title = String(body.title || '').trim()
    const maxMarks = Number(body.maxMarks)
    const marksObtained = Number(body.marksObtained)
    if (!title) return Response.json({ error: 'Test title is required.' }, { status: 400 })
    if (!Number.isFinite(maxMarks) || maxMarks <= 0) {
      return Response.json({ error: 'Valid max marks required.' }, { status: 400 })
    }
    if (!Number.isFinite(marksObtained) || marksObtained < 0 || marksObtained > maxMarks) {
      return Response.json({ error: 'Marks obtained must be between 0 and max marks.' }, { status: 400 })
    }

    const { percentage, grade, isWeakTopic } = computeGradeAndFlag(marksObtained, maxMarks)
    const drId = Number(demoRequest.id)
    const testType = ['weekly', 'monthly', 'chapter', 'mock'].includes(String(body.testType))
      ? body.testType!
      : 'weekly'

    const doc = await (payload as any).create({
      collection: 'tuition-tests',
      data: {
        demoRequest: drId,
        teacherUser: teacherUserId,
        parentUser: parentUserId,
        title: title.slice(0, 160),
        subject: String(body.subject || teacherProfile?.primarySubject || 'General').slice(0, 80),
        chapterTitle: String(body.chapterTitle || title).slice(0, 200),
        testType,
        testDate: body.testDate?.match(/^\d{4}-\d{2}-\d{2}$/) ? body.testDate : istDateKey(),
        marksObtained,
        maxMarks,
        percentage,
        grade,
        isWeakTopic,
        ...(body.teacherRemarks ? { teacherRemarks: String(body.teacherRemarks).slice(0, 1000) } : {}),
      },
      overrideAccess: true,
    })

    await notifyUsers(payload, [parentUserId], {
      type: 'tuition_test_logged',
      title: `Test Score: ${marksObtained}/${maxMarks} (${grade})`,
      body: `${title} · ${percentage}%${isWeakTopic ? ' · Flagged for revision' : ''}.`,
      entityType: 'demo-requests',
      entityId: drId,
      screen: `/parent/tracking/${drId}`,
      dedupeKey: `test:${doc.id}`,
    })

    return Response.json({ message: 'Test score saved!', test: doc }, { status: 201 })
  } catch (err) {
    console.error('[smart-tracking/tests] POST error:', err)
    return Response.json({ error: 'Could not save test marks.' }, { status: 500 })
  }
}
