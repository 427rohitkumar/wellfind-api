import { getPayload } from 'payload'
import config from '@/payload.config'
import { verifyDemoRequestAccess } from '@/services/smartTrackingService'

export async function GET(
  request: Request,
  context: { params: Promise<{ demoRequestId: string }> },
): Promise<Response> {
  try {
    const { demoRequestId } = await context.params
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    const access = await verifyDemoRequestAccess(payload, demoRequestId, user)
    if (!access.ok) return Response.json({ error: access.error }, { status: access.status })

    const { requirement } = access.data
    const url = new URL(request.url)
    const subject = String(url.searchParams.get('subject') || '').trim()
    const chapterTitle = String(url.searchParams.get('chapterTitle') || '').trim()
    const chapterIdRaw = url.searchParams.get('chapterId')
    const chapterId = chapterIdRaw && /^\d+$/.test(chapterIdRaw) ? Number(chapterIdRaw) : null

    const board = String(url.searchParams.get('board') || requirement?.board || '').trim()
    const studentClass = String(url.searchParams.get('studentClass') || requirement?.studentClass || '').trim()

    if (!chapterId && !chapterTitle) {
      return Response.json({ error: 'Provide chapterId or chapterTitle.' }, { status: 400 })
    }

    let resolvedChapterIds: number[] = chapterId ? [chapterId] : []
    if (!chapterId && chapterTitle) {
      const chRes = await (payload as any).find({
        collection: 'syllabus-chapters',
        limit: 500,
        depth: 0,
        overrideAccess: true,
      })
      const lowTitle = chapterTitle.toLowerCase()
      const lowSubj = subject.toLowerCase()
      const lowBoard = board.toLowerCase()
      const lowClass = studentClass.toLowerCase()
      resolvedChapterIds = (chRes.docs ?? [])
        .filter((ch: any) => {
          const sameName = String(ch.name || '').trim().toLowerCase() === lowTitle
          const sameSubj = !lowSubj || String(ch.subject || '').trim().toLowerCase() === lowSubj
          const sameBoard = !lowBoard || String(ch.board || '').trim().toLowerCase() === lowBoard
          const sameClass = !lowClass || String(ch.studentClass || '').trim().toLowerCase() === lowClass
          return sameName && sameSubj && sameBoard && sameClass
        })
        .map((ch: any) => Number(ch.id))
    }

    const matRes = await (payload as any).find({
      collection: 'study-materials',
      where: {
        and: [
          { track: { equals: 'school' } },
          { status: { equals: 'published' } },
        ],
      },
      limit: 500,
      depth: 0,
      overrideAccess: true,
    })

    const lowTitle = chapterTitle.toLowerCase()
    const lowSubj = subject.toLowerCase()
    const lowBoard = board.toLowerCase()
    const lowClass = studentClass.toLowerCase()
    const idSet = new Set<number>(resolvedChapterIds)

    const matched = (matRes.docs ?? []).filter((doc: any) => {
      const docChId = typeof doc.chapter === 'object' ? Number(doc.chapter?.id) : Number(doc.chapter)
      if (idSet.size > 0 && Number.isFinite(docChId) && idSet.has(docChId)) return true
      const sameBoard = !lowBoard || String(doc.board || '').trim().toLowerCase() === lowBoard
      const sameClass = !lowClass || String(doc.studentClass || '').trim().toLowerCase() === lowClass
      const sameSubj = !lowSubj || String(doc.subject || '').trim().toLowerCase() === lowSubj
      const sameTitle = Boolean(lowTitle) && String(doc.chapterTitle || '').trim().toLowerCase() === lowTitle
      return sameBoard && sameClass && sameSubj && sameTitle
    })

    const notes = matched.map((d: any) => ({
      id: Number(d.id),
      title: String(d.title || chapterTitle || 'Chapter Notes'),
      intro: d.intro ? String(d.intro) : '',
      keyPoints: Array.isArray(d.keyPoints) ? d.keyPoints.map(String).filter(Boolean) : [],
      body: d.body ? String(d.body) : '',
      videos: Array.isArray(d.videos)
        ? d.videos
            .map((v: any) => ({
              title: String(v?.title || 'Watch Video'),
              videoId: String(v?.videoId || '').trim(),
            }))
            .filter((v: { videoId: string }) => v.videoId.length > 0)
        : [],
      access: d.access === 'private' ? 'private' : 'public',
    }))

    return Response.json({
      chapterTitle,
      subject,
      notes,
    })
  }
  catch (err: unknown) {
    console.error('[smart-tracking/chapter-content] GET error:', err)
    return Response.json({ error: 'Could not load chapter notes.' }, { status: 500 })
  }
}
