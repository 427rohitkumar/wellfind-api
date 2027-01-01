import { getPayload } from 'payload'
import config from '@/payload.config'
import { requireSmartTrackingActiveAsync, verifyDemoRequestAccess } from '@/services/smartTrackingService'

function normKey(subject: unknown, title: unknown): string {
  return `${String(subject ?? '').trim().toLowerCase()}|${String(title ?? '').trim().toLowerCase()}`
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

    const { demoRequest, role, teacherUserId, parentUserId, requirement } = access.data
    const gate = await requireSmartTrackingActiveAsync(payload, access.data)
    if (gate) return gate
    if (role !== 'teacher' && role !== 'admin') {
      return Response.json({ error: 'Only the assigned teacher can import the board syllabus.' }, { status: 403 })
    }

    const body = (await request.json().catch(() => ({}))) as {
      board?: string
      studentClass?: string
      subject?: string
    }
    const board = String(body.board || requirement?.board || 'CBSE').trim()
    const studentClass = String(body.studentClass || requirement?.studentClass || '').trim()
    const subjectFilter = String(body.subject || '').trim().toLowerCase()

    if (!studentClass) {
      return Response.json({ error: 'Student class is missing on this tuition.' }, { status: 400 })
    }

    const drId = Number(demoRequest.id)

    const [masterRes, existingRes] = await Promise.all([
      (payload as any).find({
        collection: 'syllabus-chapters',
        limit: 1000,
        sort: 'position',
        depth: 0,
        overrideAccess: true,
      }),
      (payload as any).find({
        collection: 'tuition-syllabus-items',
        where: { demoRequest: { equals: drId } },
        limit: 500,
        depth: 0,
        overrideAccess: true,
      }),
    ])

    const matchingMaster = (masterRes.docs ?? []).filter((ch: any) => {
      const sameBoard = String(ch.board || '').trim().toLowerCase() === board.toLowerCase()
      const sameClass = String(ch.studentClass || '').trim().toLowerCase() === studentClass.toLowerCase()
      const sameSubj = !subjectFilter || String(ch.subject || '').trim().toLowerCase() === subjectFilter
      return sameBoard && sameClass && sameSubj
    })

    if (matchingMaster.length === 0) {
      return Response.json({
        message: `No master syllabus chapters found yet for ${board} ${studentClass}.`,
        importedCount: 0,
        skippedCount: 0,
        totalChapters: 0,
        board,
        studentClass,
      })
    }

    const existingKeys = new Set<string>(
      (existingRes.docs ?? []).map((item: any) => normKey(item.subject, item.chapterTitle)),
    )

    let importedCount = 0
    let skippedCount = 0
    let nextPos = (existingRes.docs?.length ?? 0) + 1

    for (const ch of matchingMaster) {
      const subj = String(ch.subject || 'General').trim().slice(0, 80)
      const title = String(ch.name || '').trim().slice(0, 200)
      if (!title) continue
      const key = normKey(subj, title)
      if (existingKeys.has(key)) {
        skippedCount += 1
        continue
      }
      await (payload as any).create({
        collection: 'tuition-syllabus-items',
        data: {
          demoRequest: drId,
          teacherUser: teacherUserId,
          parentUser: parentUserId,
          board: board.slice(0, 40),
          studentClass: studentClass.slice(0, 40),
          subject: subj,
          chapterTitle: title,
          status: 'not_started',
          progressPercent: 0,
          position: Number(ch.position) > 0 ? Number(ch.position) : nextPos,
        },
        overrideAccess: true,
      })
      existingKeys.add(key)
      importedCount += 1
      nextPos += 1
    }

    const msg = importedCount > 0
      ? `Imported ${importedCount} chapter${importedCount === 1 ? '' : 's'} from ${board} ${studentClass}.`
      : `All ${skippedCount} chapters from ${board} ${studentClass} are already synced.`

    return Response.json({
      message: msg,
      importedCount,
      skippedCount,
      totalChapters: matchingMaster.length,
      board,
      studentClass,
    })
  }
  catch (err: unknown) {
    console.error('[smart-tracking/syllabus/import-master] POST error:', err)
    return Response.json({ error: 'Could not import board syllabus.' }, { status: 500 })
  }
}
