import { apiError, apiSuccess, handleRouteError, parseJsonObject, requireSuperAdmin } from '@/lib/api'
import { can } from '@/lib/permissions'
import { assertNotInLibrary } from '@/services/paperLibraryService'
import { paperInstructions, paperMeta, sanitizeSections, withTeachers } from '@/services/questionPaperService'
import { ServiceError } from '@/services/studentService'
import { checkSyllabus } from '@/services/syllabusService'

export async function GET(request: Request): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    if (!can(auth.user, 'question_papers', 'read') && !can(auth.user, 'tests', 'read')) {
      return apiError('Forbidden', 403)
    }

    const sp = new URL(request.url).searchParams
    const studentClass = sp.get('studentClass')?.trim()
    const status = sp.get('status')?.trim()
    const q = sp.get('q')?.trim().toLowerCase()
    const category = sp.get('category')?.trim().toLowerCase()
    const testCategory = sp.get('testCategory')?.trim()
    const testType = sp.get('testType')?.trim()
    const subject = sp.get('subject')?.trim().toLowerCase()
    const academicSession = sp.get('academicSession')?.trim()
    const board = sp.get('board')?.trim()
    const library = sp.get('library')?.trim()

    const whereAnd: Record<string, any>[] = []
    if (studentClass && studentClass !== 'all') whereAnd.push({ studentClass: { equals: studentClass } })
    if (status && status !== 'all') whereAnd.push({ status: { equals: status } })
    if (testCategory && testCategory !== 'all') whereAnd.push({ testCategory: { equals: testCategory } })
    if (testType && testType !== 'all') whereAnd.push({ testType: { equals: testType } })
    if (academicSession && academicSession !== 'all') whereAnd.push({ academicSession: { equals: academicSession } })
    if (board && board !== 'all') whereAnd.push({ board: { equals: board } })
    if (library === 'requested') whereAnd.push({ libraryStatus: { equals: 'requested' } })

    const payload = auth.payload
    const res = await (payload as any).find({
      collection: 'question-papers',
      ...(whereAnd.length ? { where: { and: whereAnd } } : {}),
      sort: '-updatedAt',
      limit: 1000,
      depth: 0,
      overrideAccess: true,
    })

    // A teacher's unfinished paper is private until they send or publish it.
    let docs = ((res.docs || []) as Record<string, any>[]).filter((d) => !(d.ownerTeacher && d.status === 'draft'))
    if (category && category !== 'all') {
      docs = docs.filter(
        (d) => Array.isArray(d.sections) && d.sections.some((s: any) => s?.category === category),
      )
    }
    if (subject && subject !== 'all') docs = docs.filter((d) => String(d.subject || '').toLowerCase() === subject)
    if (q) {
      docs = docs.filter((d) =>
        `${d.code || ''} ${d.title || ''} ${d.studentClass || ''} ${d.subject || ''} ${d.topic || ''}`.toLowerCase().includes(q),
      )
    }

    let result = await withTeachers(payload, docs)
    if (library === 'in') result = result.filter((d) => d.inLibrary)
    return apiSuccess({ docs: result, totalDocs: result.length }, 'Question papers loaded.')
  } catch (err) {
    return handleRouteError(err, 'Failed to load question papers.')
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const auth = await requireSuperAdmin(request)
    if (!auth.ok) return auth.response
    if (!can(auth.user, 'question_papers', 'write')) {
      return apiError('Only Assessment Manager or Super Admin can create question papers.', 403)
    }

    const parsed = await parseJsonObject(request)
    if (!parsed.ok) return parsed.response
    const body = parsed.data

    const code = String(body.code || '').trim().toUpperCase()
    const title = String(body.title || '').trim()
    const studentClass = String(body.studentClass || '').trim()
    if (!code) return apiError('Paper code is required.', 400)
    if (!title) return apiError('Paper title is required.', 400)
    if (!studentClass) return apiError('Class is required.', 400)

    const meta = paperMeta(body)
    const sections = sanitizeSections(body.sections, meta.testCategory)

    const payload = auth.payload
    const data = {
      code,
      title,
      studentClass,
      mode: ['both', 'physical', 'digital'].includes(String(body.mode)) ? body.mode : 'both',
      status: ['draft', 'published', 'archived'].includes(String(body.status)) ? String(body.status) : 'draft',
      durationMinutes: Math.max(5, Number(body.durationMinutes || 45)),
      totalMarks: Math.max(1, Number(body.totalMarks || 100)),
      instructions: paperInstructions(body.instructions),
      sections,
      createdBy: auth.user.id,
      ...meta,
    }
    const published = data.status === 'published'
    await checkSyllabus(payload, data, published)
    // A published academic paper by staff goes straight into the library.
    if (published && data.testCategory === 'academic') await assertNotInLibrary(payload, data)
    const doc = await (payload as any).create({ collection: 'question-papers', data, overrideAccess: true })

    return apiSuccess({ doc }, 'Question paper created.', 201)
  } catch (err) {
    if (err instanceof ServiceError) return apiError(err.message, err.status)
    return handleRouteError(err, 'Failed to create question paper.')
  }
}
