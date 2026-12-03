import { apiError, apiSuccess, handleRouteError, parseJsonObject, requireSuperAdmin } from '@/lib/api'
import { can } from '@/lib/permissions'

function sanitizeSections(raw: unknown) {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new Error('At least one section is required.')
  }
  return raw.map((sec: any, idx: number) => ({
    category: ['psychology', 'interest', 'creativity', 'academic'].includes(sec?.category)
      ? sec.category
      : 'academic',
    title: String(sec?.title || `Section ${idx + 1}`).trim().slice(0, 120),
    pattern: String(sec?.pattern || 'mixed').trim().slice(0, 40),
    instructions: String(sec?.instructions || '').trim().slice(0, 600),
    questions: Array.isArray(sec?.questions)
      ? sec.questions
          .filter((q: any) => String(q?.prompt || '').trim())
          .map((q: any) => ({
            prompt: String(q.prompt).trim().slice(0, 4000),
            marks: Math.max(0, Number(q?.marks ?? 1)),
            questionType: q?.questionType === 'subjective' ? 'subjective' : 'objective',
            subType: String(q?.subType || q?.pattern || sec?.pattern || 'mcq').trim().slice(0, 40),
            pattern: String(q?.pattern || q?.subType || sec?.pattern || 'mcq').trim().slice(0, 40),
            options: Array.isArray(q?.options) ? q.options.map((o: any) => String(o).trim()).filter(Boolean) : [],
            correctOptions: Array.isArray(q?.correctOptions)
              ? q.correctOptions.map((c: any) => Number(c)).filter((n: number) => Number.isInteger(n) && n >= 0)
              : [],
            answerLines: Math.max(1, Math.min(20, Number(q?.answerLines ?? 3))),
            rubric: String(q?.rubric || '').trim().slice(0, 1000),
            answerKey: String(q?.answerKey || '').trim().slice(0, 500),
          }))
      : [],
  }))
}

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

    const whereAnd: Record<string, any>[] = []
    if (studentClass && studentClass !== 'all') whereAnd.push({ studentClass: { equals: studentClass } })
    if (status && status !== 'all') whereAnd.push({ status: { equals: status } })

    const payload = auth.payload
    const res = await (payload as any).find({
      collection: 'question-papers',
      ...(whereAnd.length ? { where: { and: whereAnd } } : {}),
      sort: '-updatedAt',
      limit: 200,
      depth: 0,
      overrideAccess: true,
    })

    let docs = (res.docs || []) as Record<string, any>[]
    if (category && category !== 'all') {
      docs = docs.filter(
        (d) => Array.isArray(d.sections) && d.sections.some((s: any) => s?.category === category),
      )
    }
    if (q) {
      docs = docs.filter((d) =>
        `${d.code || ''} ${d.title || ''} ${d.studentClass || ''}`.toLowerCase().includes(q),
      )
    }

    return apiSuccess({ docs, totalDocs: docs.length }, 'Question papers loaded.')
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

    let sections: ReturnType<typeof sanitizeSections>
    try {
      sections = sanitizeSections(body.sections)
    } catch (e: any) {
      return apiError(e?.message || 'Invalid sections.', 400)
    }

    const payload = auth.payload
    const doc = await (payload as any).create({
      collection: 'question-papers',
      data: {
        code,
        title,
        studentClass,
        mode: ['both', 'physical', 'digital'].includes(String(body.mode)) ? body.mode : 'both',
        status: ['draft', 'published', 'archived'].includes(String(body.status)) ? body.status : 'draft',
        durationMinutes: Math.max(5, Number(body.durationMinutes || 45)),
        totalMarks: Math.max(1, Number(body.totalMarks || 100)),
        instructions: String(body.instructions || '').trim(),
        sections,
        createdBy: auth.user.id,
      },
      overrideAccess: true,
    })

    return apiSuccess({ doc }, 'Question paper created.', 201)
  } catch (err) {
    return handleRouteError(err, 'Failed to create question paper.')
  }
}
