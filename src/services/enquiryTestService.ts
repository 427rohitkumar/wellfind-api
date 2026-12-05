import { randomBytes, randomInt } from 'crypto'
import type { Payload } from 'payload'
import type { AuthUserRecord } from '@/lib/api'
import { getPublicWebBaseUrl } from '@/lib/api'
import { capturePayment, createOrder, fetchPayment, getRazorpayConfig, verifyCheckoutSignature, type RazorpayPayment } from '@/lib/razorpay'
import { testModes, testPaymentStatuses, testStatuses, type TestMode, type TestStatus } from '@/collections/EnquiryTests'
import { gradeOnlineAnswers } from '@/lib/onlineGrading'
import { clearLinkFailures, isLinkLocked, onlineWindow, recordLinkFailure, SUBMIT_GRACE_MS } from '@/lib/onlineTestWindow'
import { normalizePhone10, normalizeWhatsappPhone } from '@/lib/phone'
import { extractRelationId, extractSubjectNames, isKidsClass, parsePaginationParams, parsePositiveIntId } from '@/lib/studentValidation'
import { ServiceError } from '@/services/studentService'
import { pushTestAssigned } from '@/services/pushEvents'
import { snapshotAssessmentTerms } from '@/services/finance/assessmentFinanceService'
import { postLedgerEntry } from '@/services/finance/ledgerService'
import { toPaise } from '@/services/finance/money'

export function getTestFees(): Record<TestMode, number> {
  const n = (v: string | undefined, d: number) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d)
  return { physical: n(process.env.TEST_FEE_PHYSICAL, 99), digital: n(process.env.TEST_FEE_DIGITAL, 49) }
}

/** Allowed forward moves of the test itself. Payment is tracked separately. */
const TRANSITIONS: Record<TestStatus, readonly TestStatus[]> = {
  requested: ['scheduled', 'cancelled'],
  scheduled: ['conducted', 'requested', 'cancelled'],
  conducted: ['report_ready', 'cancelled'],
  report_ready: [],
  cancelled: [],
}

/** A student can ask for the test from the moment their details are verified. */
const ENQUIRY_STATUSES_FOR_TEST = ['in_progress', 'test']

export function levelOf(score: unknown): 'excellent' | 'good' | 'average' | 'needs_support' | null {
  if (typeof score !== 'number') return null
  return score >= 80 ? 'excellent' : score >= 60 ? 'good' : score >= 40 ? 'average' : 'needs_support'
}

const bad = (field: string, message: string) => new ServiceError(message, 400, [{ field, message }])

const extraScoresOf = (report: Record<string, any>) =>
  (Array.isArray(report.extraScores) ? report.extraScores : []).map((x: Record<string, any>) => ({ label: x.label as string, score: x.score as number, level: levelOf(x.score) }))

function serializeReport(report: Record<string, any>) {
  const entered = ['iqScore', 'creativityScore', 'academicScore'].some((k) => typeof report[k] === 'number') || extraScoresOf(report).length > 0
  if (!entered) return null
  return {
    iqScore: report.iqScore ?? null,
    creativityScore: report.creativityScore ?? null,
    academicScore: report.academicScore ?? null,
    iqLevel: levelOf(report.iqScore),
    creativityLevel: levelOf(report.creativityScore),
    academicLevel: levelOf(report.academicScore),
    extraScores: extraScoresOf(report),
    strengths: report.strengths ?? null,
    improvementAreas: report.improvementAreas ?? null,
    recommendation: report.recommendation ?? null,
    hoursPerWeek: report.hoursPerWeek ?? null,
    testerNotes: report.testerNotes ?? null,
    reportedAt: report.reportedAt ?? null,
  }
}

function computeTestShare(doc: Record<string, any>) {
  const mode = doc.mode === 'physical' ? 'physical' : 'digital'
  const feeRupees = Number(doc.fee ?? (mode === 'physical' ? 99 : 49))
  const defaultPct = mode === 'physical' ? 80 : 20
  const sharePct = typeof doc.testerSharePercent === 'number' ? doc.testerSharePercent : defaultPct
  const feePaise = toPaise(feeRupees)
  const testerPayoutPaise =
    typeof doc.testerPayoutPaise === 'number' ? doc.testerPayoutPaise : Math.round((feePaise * sharePct) / 100)
  const wellfindSharePaise =
    typeof doc.wellfindSharePaise === 'number' ? doc.wellfindSharePaise : Math.max(0, feePaise - testerPayoutPaise)
  return {
    testerSharePercent: sharePct,
    testerPayoutPaise,
    teacherEarning: Number((testerPayoutPaise / 100).toFixed(2)),
    wellfindSharePaise,
    wellfindEarning: Number((wellfindSharePaise / 100).toFixed(2)),
    testerPayoutStatus: doc.testerPayoutStatus ?? 'pending',
    testerPayoutPaidAt: doc.testerPayoutPaidAt ?? null,
    testerPayoutReference: doc.testerPayoutReference ?? null,
    earningCredited: doc.status === 'report_ready',
  }
}

export function serializeQuestionPaperDoc(qp: Record<string, any> | null, stripKeys = false) {
  if (!qp || typeof qp !== 'object') return null
  const sections = Array.isArray(qp.sections)
    ? qp.sections.map((s: any) => ({
        category: s.category,
        title: s.title,
        instructions: s.instructions || '',
        questions: Array.isArray(s.questions)
          ? s.questions.map((q: any) => ({
              prompt: q.prompt,
              marks: Number(q.marks ?? 1),
              questionType: q.questionType || 'objective',
              subType: q.subType || q.pattern || 'mcq',
              options: Array.isArray(q.options) ? q.options : [],
              answerLines: Number(q.answerLines || 4),
              ...(stripKeys
                ? {}
                : {
                    correctOptions: Array.isArray(q.correctOptions) ? q.correctOptions : [],
                    rubric: q.rubric || q.answerKey || '',
                  }),
            }))
          : [],
      }))
    : []
  return {
    id: qp.id,
    code: qp.code,
    title: qp.title,
    studentClass: qp.studentClass,
    subject: qp.subject || '',
    topic: qp.topic || '',
    testCategory: qp.testCategory ?? 'growth_checkup',
    mode: qp.mode,
    durationMinutes: Number(qp.durationMinutes || 45),
    totalMarks: Number(qp.totalMarks || 100),
    instructions: qp.instructions || '',
    sections,
  }
}

export function serializeTest(doc: Record<string, any>) {
  const enquiry = doc.studentEnquiry && typeof doc.studentEnquiry === 'object' ? doc.studentEnquiry : null
  const tester = doc.tester && typeof doc.tester === 'object' ? doc.tester : null
  const qpObj = doc.questionPaper && typeof doc.questionPaper === 'object' ? doc.questionPaper : null
  const report = (doc.report ?? {}) as Record<string, any>
  const ot = (doc.onlineTest ?? {}) as Record<string, any>
  const share = computeTestShare(doc)
  return {
    id: doc.id,
    mode: doc.mode,
    fee: doc.fee,
    status: doc.status,
    ...share,
    questionPaperId: extractRelationId(doc.questionPaper),
    questionPaper: serializeQuestionPaperDoc(qpObj, false),
    onlineTest: {
      hasLink: Boolean(ot.token),
      window: doc.mode === 'digital' && qpObj ? onlineWindow(doc.scheduledAt, qpObj.durationMinutes) : null,
      token: ot.token ?? null,
      accessPin: ot.accessPin ?? null,
      generatedAt: ot.generatedAt ?? null,
      startedAt: ot.startedAt ?? null,
      submittedAt: ot.submittedAt ?? null,
      submissionStatus: ot.submissionStatus ?? 'not_started',
      answers: ot.answers ?? null,
      subjectiveMarks: ot.subjectiveMarks ?? null,
      objectiveScore: ot.objectiveScore ?? null,
      subjectiveScore: ot.subjectiveScore ?? null,
      totalScore: ot.totalScore ?? null,
      maxScore: ot.maxScore ?? null,
    },
    payment: {
      status: doc.payment?.status ?? 'pending',
      paidAt: doc.payment?.paidAt ?? null,
      reference: doc.payment?.reference ?? null,
      note: doc.payment?.note ?? null,
      paymentToken: doc.payment?.paymentToken ?? null,
      razorpayOrderId: doc.payment?.razorpayOrderId ?? null,
    },
    studentEnquiryId: extractRelationId(doc.studentEnquiry),
    student: enquiry
      ? {
          id: enquiry.id,
          name: enquiry.name,
          phoneNumber: enquiry.phoneNumber,
          studentClass: enquiry.studentClass,
          subjects: extractSubjectNames(enquiry.subjects),
          locality: enquiry.locality,
          preferredTiming: enquiry.preferredTiming,
          enquiryStatus: enquiry.enquiryStatus,
        }
      : null,
    tester: tester ? { id: tester.id, email: tester.email, role: tester.role } : doc.tester ? { id: doc.tester } : null,
    scheduledAt: doc.scheduledAt ?? null,
    venue: doc.venue ?? null,
    schedulingNote: doc.schedulingNote ?? null,
    conductedAt: doc.conductedAt ?? null,
    report: serializeReport(report),
    history: Array.isArray(doc.history) ? doc.history.map((h: Record<string, any>) => ({ type: h.type, at: h.at, note: h.note ?? null })) : [],
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  }
}

async function load(payload: Payload, id: number) {
  const doc = await (payload as any).findByID({ collection: 'enquiry-tests', id, depth: 1, disableErrors: true, overrideAccess: true })
  if (!doc) throw new ServiceError('Test not found.', 404)
  return doc as Record<string, any>
}

const note = (type: string, admin: AuthUserRecord, text?: string) => ({ type, at: new Date().toISOString(), by: admin.id, ...(text ? { note: text.slice(0, 290) } : {}) })

export async function listTests(payload: Payload, sp: URLSearchParams) {
  const { page, limit } = parsePaginationParams(sp)
  const and: Record<string, any>[] = []
  const status = sp.get('status')
  if (status && (testStatuses as readonly string[]).includes(status)) and.push({ status: { equals: status } })
  const mode = sp.get('mode')
  if (mode && (testModes as readonly string[]).includes(mode)) and.push({ mode: { equals: mode } })
  const pay = sp.get('payment')
  if (pay && (testPaymentStatuses as readonly string[]).includes(pay)) and.push({ 'payment.status': { equals: pay } })
  const enquiry = parsePositiveIntId(sp.get('enquiry') ?? '')
  if (enquiry) and.push({ studentEnquiry: { equals: enquiry } })
  const search = sp.get('search')?.trim()
  if (search) {
    const found = await (payload as any).find({
      collection: 'student-enquiries',
      where: { or: [{ name: { contains: search } }, { phoneNumber: { contains: search } }] },
      limit: 100,
      depth: 0,
      overrideAccess: true,
    })
    and.push({ studentEnquiry: { in: found.docs.map((d: any) => d.id) } })
  }
  const res = await (payload as any).find({
    collection: 'enquiry-tests',
    where: and.length ? { and } : {},
    sort: '-createdAt',
    page,
    limit,
    depth: 1,
    overrideAccess: true,
  })

  const count = (where: Record<string, any>) =>
    (payload as any).count({ collection: 'enquiry-tests', where, overrideAccess: true }).then((r: any) => r.totalDocs as number)
  const [
    requested,
    awaitingPayment,
    scheduled,
    conducted,
    reportReady,
    onlineCount,
    offlineCount,
    skippedCount,
  ] = await Promise.all([
    count({ status: { equals: 'requested' } }),
    count({ and: [{ 'payment.status': { equals: 'pending' } }, { status: { not_in: ['cancelled', 'report_ready'] } }] }),
    count({ status: { equals: 'scheduled' } }),
    count({ status: { equals: 'conducted' } }),
    count({ status: { equals: 'report_ready' } }),
    count({ and: [{ mode: { equals: 'digital' } }, { status: { not_equals: 'cancelled' } }] }),
    count({ and: [{ mode: { equals: 'physical' } }, { status: { not_equals: 'cancelled' } }] }),
    (payload as any)
      .count({
        collection: 'student-enquiries',
        where: { testSkipped: { equals: true } },
        overrideAccess: true,
      })
      .then((r: any) => r.totalDocs as number),
  ])

  return {
    docs: (res.docs as Record<string, any>[]).map(serializeTest),
    totalDocs: res.totalDocs,
    totalPages: res.totalPages,
    page: res.page,
    limit: res.limit,
    hasNextPage: res.hasNextPage,
    hasPrevPage: res.hasPrevPage,
    fees: getTestFees(),
    counts: {
      requested,
      awaitingPayment,
      scheduled,
      conducted,
      reportReady,
      onlineCount,
      offlineCount,
      skippedCount,
    },
  }
}

export async function getTest(payload: Payload, id: number) {
  return { ...serializeTest(await load(payload, id)), fees: getTestFees() }
}

/** Starts a test for an enquiry. The enquiry moves to the `test` status. */
export async function createTest(payload: Payload, body: Record<string, unknown>, admin: AuthUserRecord) {
  const enquiryId = typeof body.studentEnquiryId === 'number' ? body.studentEnquiryId : parsePositiveIntId(String(body.studentEnquiryId ?? ''))
  if (!enquiryId) throw bad('studentEnquiryId', 'studentEnquiryId is required.')
  const mode = body.mode
  if (typeof mode !== 'string' || !(testModes as readonly string[]).includes(mode)) throw bad('mode', "mode must be 'physical' or 'digital'.")

  const enquiry = (await (payload as any).findByID({ collection: 'student-enquiries', id: enquiryId, depth: 0, disableErrors: true, overrideAccess: true })) as Record<string, any> | null
  if (!enquiry) throw new ServiceError('Student enquiry not found.', 404)
  if (isKidsClass(enquiry.studentClass)) {
    throw new ServiceError('Assessment test is not applicable for Wellfind Kids enquiries.', 400, [
      { field: 'studentEnquiryId', message: 'Assessment test is not applicable for Wellfind Kids.' },
    ])
  }
  if (!ENQUIRY_STATUSES_FOR_TEST.includes(String(enquiry.enquiryStatus))) {
    throw new ServiceError('The test can be requested once the enquiry is verified (In Progress).', 409, [{ field: 'studentEnquiryId', message: `Enquiry is "${enquiry.enquiryStatus}".` }])
  }
  const existing = await (payload as any).find({
    collection: 'enquiry-tests',
    where: { and: [{ studentEnquiry: { equals: enquiryId } }, { status: { not_equals: 'cancelled' } }] },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  if (existing.docs.length > 0) throw new ServiceError('This student already has an active test.', 409)

  const snapshot = await snapshotAssessmentTerms(payload, mode as TestMode)
  const created = await (payload as any).create({
    collection: 'enquiry-tests',
    data: {
      studentEnquiry: enquiryId,
      mode,
      fee: snapshot.fee,
      testerSharePercent: snapshot.testerSharePercent,
      testerPayoutPaise: snapshot.testerPayoutPaise,
      wellfindSharePaise: snapshot.wellfindSharePaise,
      testerPayoutStatus: 'pending',
      rateSnapshot: snapshot.rateSnapshot,
      status: 'requested',
      payment: { status: 'pending' },
      history: [note('requested', admin, `${mode} test requested`)],
      createdBy: admin.id,
    },
    overrideAccess: true,
  })

  await (payload as any).update({
    collection: 'student-enquiries',
    id: enquiryId,
    data: { enquiryStatus: 'test', testMode: mode },
    overrideAccess: true,
    context: { skipMail: true },
  })
  return getTest(payload, created.id)
}

function parseReport(raw: unknown, existing: Record<string, any>) {
  if (!raw || typeof raw !== 'object') throw bad('report', 'report must be an object.')
  const r = raw as Record<string, unknown>
  const out: Record<string, unknown> = { ...existing }
  for (const k of ['iqScore', 'creativityScore', 'academicScore'] as const) {
    if (r[k] === undefined) continue
    const v = r[k]
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 100) throw bad(k, `${k} must be a number from 0 to 100.`)
    out[k] = Math.round(v * 10) / 10
  }
  for (const k of ['strengths', 'improvementAreas', 'recommendation', 'testerNotes'] as const) {
    if (r[k] === undefined) continue
    if (typeof r[k] !== 'string' || (r[k] as string).length > 2000) throw bad(k, `${k} must be text of at most 2000 characters.`)
    out[k] = (r[k] as string).trim()
  }
  if (r.hoursPerWeek !== undefined) {
    const h = r.hoursPerWeek
    if (h !== null && (typeof h !== 'number' || h < 0 || h > 40)) throw bad('hoursPerWeek', 'hoursPerWeek must be between 0 and 40.')
    out.hoursPerWeek = h
  }
  if (r.extraScores !== undefined) {
    const list = r.extraScores
    if (!Array.isArray(list) || list.length > 10) throw bad('extraScores', 'Add at most 10 other scores.')
    out.extraScores = list.map((x: any, i) => {
      const label = typeof x?.label === 'string' ? x.label.trim() : ''
      if (!label || label.length > 60) throw bad(`extraScores.${i}.label`, 'Name each score (up to 60 characters).')
      if (typeof x.score !== 'number' || !Number.isFinite(x.score) || x.score < 0 || x.score > 100) throw bad(`extraScores.${i}.score`, `${label} must be a number from 0 to 100.`)
      return { label, score: Math.round(x.score * 10) / 10 }
    })
  }
  return out
}

/** A report can be finished only with the three main scores and guidance for the teacher. */
function finishedReport(r: Record<string, any>) {
  for (const k of ['iqScore', 'creativityScore', 'academicScore']) {
    if (typeof r[k] !== 'number') throw bad(k, 'Enter all three scores before finishing the report.')
  }
  if (!String(r.recommendation || '').trim()) throw bad('recommendation', 'Add guidance for the teacher.')
  return { ...r, reportedAt: new Date().toISOString() }
}

/** One update endpoint for everything an admin does on a test; each step is validated server-side. */
export async function updateTest(payload: Payload, id: number, body: Record<string, unknown>, admin: AuthUserRecord) {
  const doc = await load(payload, id)
  const current = doc.status as TestStatus
  const data: Record<string, any> = {}
  const events: ReturnType<typeof note>[] = []

  if (current === 'report_ready' || current === 'cancelled') {
    throw new ServiceError(`A ${current.replace('_', ' ')} test can no longer be changed.`, 409)
  }

  // Mode can change only before anything is paid.
  if (body.mode !== undefined) {
    if (typeof body.mode !== 'string' || !(testModes as readonly string[]).includes(body.mode)) throw bad('mode', "mode must be 'physical' or 'digital'.")
    if (body.mode !== doc.mode) {
      if (current !== 'requested' || (doc.payment?.status && doc.payment.status !== 'pending')) {
        throw new ServiceError('The mode cannot be changed after payment or scheduling.', 409)
      }
      data.mode = body.mode
      data.fee = getTestFees()[body.mode as TestMode]
      events.push(note('mode_changed', admin, `Changed to ${body.mode}`))
    }
  }

  // Payment (status tracking only: the online payment process is added later).
  if (body.paymentStatus !== undefined) {
    if (typeof body.paymentStatus !== 'string' || !(testPaymentStatuses as readonly string[]).includes(body.paymentStatus)) throw bad('paymentStatus', 'Invalid payment status.')
    data.payment = {
      ...(doc.payment ?? {}),
      status: body.paymentStatus,
      paidAt: body.paymentStatus === 'paid' ? new Date().toISOString() : null,
      ...(typeof body.paymentReference === 'string' ? { reference: body.paymentReference.trim().slice(0, 120) } : {}),
      ...(typeof body.paymentNote === 'string' ? { note: body.paymentNote.trim().slice(0, 300) } : {}),
    }
    events.push(note(`payment_${body.paymentStatus}`, admin))
  }

  const nextMode = (data.mode ?? doc.mode) as TestMode
  if (nextMode === 'physical' && (body.report !== undefined || body.status === 'report_ready')) {
    throw new ServiceError('The result of a physical test is entered by the allocated teacher.', 409, [{ field: 'report', message: 'Teacher entry only.' }])
  }

  // Tester, schedule, venue.
  if (body.tester !== undefined) {
    if (body.tester === null) data.tester = null
    else {
      const tid = typeof body.tester === 'number' ? body.tester : parsePositiveIntId(String(body.tester))
      if (!tid) throw bad('tester', 'tester must be a user id.')
      const user = await (payload as any).findByID({ collection: 'users', id: tid, depth: 0, disableErrors: true, overrideAccess: true })
      if (!user || user.status !== 'active') throw bad('tester', 'The tester must be an active user.')
      if (user.role !== 'teacher') throw bad('tester', 'Choose an active teacher account to conduct this test.')
      data.tester = tid
      events.push(note('tester_assigned', admin, user.email))
    }
  }
  if (body.questionPaper !== undefined) {
    if (body.questionPaper === null || body.questionPaper === '') {
      data.questionPaper = null
    } else {
      const qpId = typeof body.questionPaper === 'number' ? body.questionPaper : parsePositiveIntId(String(body.questionPaper))
      if (!qpId) throw bad('questionPaper', 'Invalid question paper ID.')
      const qp = await (payload as any).findByID({ collection: 'question-papers', id: qpId, depth: 0, disableErrors: true, overrideAccess: true })
      if (!qp) throw bad('questionPaper', 'Question paper not found.')
      if (qp.testCategory === 'academic') throw bad('questionPaper', 'Choose a Growth Check-up paper for an admission test.')
      data.questionPaper = qpId
    }
  }
  if (body.scheduledAt !== undefined) {
    if (body.scheduledAt === null) data.scheduledAt = null
    else if (typeof body.scheduledAt !== 'string' || Number.isNaN(Date.parse(body.scheduledAt))) throw bad('scheduledAt', 'scheduledAt must be a valid date and time.')
    else data.scheduledAt = new Date(body.scheduledAt).toISOString()
  }
  for (const k of ['venue', 'schedulingNote'] as const) {
    if (body[k] !== undefined) {
      if (typeof body[k] !== 'string' || (body[k] as string).length > (k === 'venue' ? 500 : 1000)) throw bad(k, `${k} is too long.`)
      data[k] = (body[k] as string).trim()
    }
  }
  if (body.testerSharePercent !== undefined && body.testerSharePercent !== null && body.testerSharePercent !== '') {
    const pct = Number(body.testerSharePercent)
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      throw bad('testerSharePercent', 'Commission percentage must be between 0 and 100.')
    }
    const feePaise = toPaise(Number(doc.fee ?? (nextMode === 'physical' ? 99 : 49)))
    const testerPayoutPaise = Math.round((feePaise * pct) / 100)
    data.testerSharePercent = pct
    data.testerPayoutPaise = testerPayoutPaise
    data.wellfindSharePaise = Math.max(0, feePaise - testerPayoutPaise)
  }
  if (body.report !== undefined) data.report = parseReport(body.report, doc.report ?? {})

  // Status move.
  if (body.status !== undefined) {
    const next = body.status as TestStatus
    if (typeof body.status !== 'string' || !(testStatuses as readonly string[]).includes(next)) throw bad('status', 'Invalid status.')
    if (next !== current) {
      if (!TRANSITIONS[current].includes(next)) throw new ServiceError(`Cannot move a test from "${current}" to "${next}".`, 409)
      const merged = { ...doc, ...data }
      const mode = merged.mode as TestMode
      const payOk = ['paid', 'waived'].includes(merged.payment?.status)
      if (next === 'scheduled') {
        if (!payOk) throw new ServiceError('Payment must be paid or waived before the test is scheduled.', 409, [{ field: 'paymentStatus', message: 'Payment is pending.' }])
        if (!merged.scheduledAt) throw bad('scheduledAt', 'Choose a date and time.')
        if (mode === 'physical') {
          const testerId = extractRelationId(merged.tester)
          if (!testerId) throw bad('tester', 'Allocate a teacher for a physical test.')
          const tester = await (payload as any).findByID({ collection: 'users', id: testerId, depth: 0, disableErrors: true, overrideAccess: true })
          if (!tester || tester.role !== 'teacher' || tester.status !== 'active') throw bad('tester', 'A physical test is taken by an active teacher.')
          if (!String(merged.venue || '').trim()) throw bad('venue', 'Add the address where the test will be held.')
        }
      }
      if (next === 'report_ready') data.report = finishedReport((merged.report ?? {}) as Record<string, any>)
      if (next === 'conducted') data.conductedAt = new Date().toISOString()
      data.status = next
      events.push(note(next, admin))
    }
  }

  if (Object.keys(data).length === 0) throw bad('body', 'Nothing to update.')
  if (events.length) data.history = [...(Array.isArray(doc.history) ? doc.history : []), ...events]

  await (payload as any).update({ collection: 'enquiry-tests', id, data, overrideAccess: true })

  // Tell the teacher when a booked test becomes theirs, or its time changes.
  const after = { ...doc, ...data } as Record<string, any>
  const teacherId = extractRelationId(after.tester)
  if (after.status === 'scheduled' && teacherId && (data.status === 'scheduled' || data.tester !== undefined || data.scheduledAt !== undefined)) {
    pushTestAssigned(payload, teacherId, {
      id,
      mode: after.mode,
      scheduledAt: after.scheduledAt,
      studentName: typeof doc.studentEnquiry === 'object' ? doc.studentEnquiry?.name : undefined,
    })
  }

  // Keep the enquiry's own test summary in step for its detail page.
  const enquiryId = extractRelationId(doc.studentEnquiry)
  if (enquiryId && (data.scheduledAt !== undefined || data.venue !== undefined)) {
    await (payload as any).update({
      collection: 'student-enquiries',
      id: enquiryId,
      data: { ...(data.scheduledAt !== undefined ? { testScheduledAt: data.scheduledAt } : {}), ...(data.venue !== undefined ? { testVenue: data.venue } : {}) },
      overrideAccess: true,
      context: { skipMail: true },
    })
  }
  return getTest(payload, id)
}

/* ---------------------------- Allocated teacher ---------------------------- */

/** The teacher sees booked physical tests allocated to them. */
const TEACHER_VISIBLE: TestStatus[] = ['scheduled', 'conducted', 'report_ready']

function serializeForTester(doc: Record<string, any>) {
  const t = serializeTest(doc)
  const open = t.status !== 'report_ready'
  const s = t.student
  const hideOnlineQuestions = t.mode === 'digital' && t.onlineTest?.submissionStatus !== 'submitted'
  const questionPaper = t.questionPaper
    ? hideOnlineQuestions
      ? { ...t.questionPaper, sections: [] }
      : t.questionPaper
    : null
  return {
    id: t.id,
    mode: t.mode,
    fee: t.fee,
    status: t.status,
    testerSharePercent: t.testerSharePercent,
    testerPayoutPaise: t.testerPayoutPaise,
    teacherEarning: t.teacherEarning,
    testerPayoutStatus: t.testerPayoutStatus,
    testerPayoutPaidAt: t.testerPayoutPaidAt,
    testerPayoutReference: t.testerPayoutReference,
    earningCredited: t.earningCredited,
    questionPaperId: t.questionPaperId,
    questionPaper,
    onlineTest: t.onlineTest,
    scheduledAt: t.scheduledAt,
    venue: t.venue,
    schedulingNote: t.schedulingNote,
    conductedAt: t.conductedAt,
    canEnterResult: open,
    student: s
      ? {
          name: s.name,
          studentClass: s.studentClass,
          subjects: s.subjects,
          locality: s.locality,
          preferredTiming: s.preferredTiming,
          // The phone number is needed only until the result is in.
          phoneNumber: open ? s.phoneNumber : null,
        }
      : null,
    report: t.report,
  }
}

/** Anything not allocated to this teacher looks like "not found". */
async function ownTest(payload: Payload, user: AuthUserRecord, id: number) {
  const doc = await load(payload, id)
  if (extractRelationId(doc.tester) !== user.id || !TEACHER_VISIBLE.includes(doc.status as TestStatus)) {
    throw new ServiceError('Test not found.', 404)
  }
  return doc
}

export async function listTesterTests(payload: Payload, user: AuthUserRecord) {
  const res = await (payload as any).find({
    collection: 'enquiry-tests',
    where: { and: [{ tester: { equals: user.id } }, { status: { in: TEACHER_VISIBLE } }] },
    sort: '-scheduledAt',
    limit: 100,
    depth: 1,
    overrideAccess: true,
  })
  return { docs: (res.docs as Record<string, any>[]).map(serializeForTester) }
}

export async function getTesterTest(payload: Payload, user: AuthUserRecord, id: number) {
  return serializeForTester(await ownTest(payload, user, id))
}

/**
 * The allocated teacher records the visit: `{ report?, submit? }`. Saving keeps a draft and marks the
 * test conducted; `submit: true` finishes the report, after which it can no longer be changed.
 */
export async function saveTesterResult(payload: Payload, user: AuthUserRecord, id: number, body: Record<string, unknown>) {
  const doc = await ownTest(payload, user, id)
  if (doc.status === 'report_ready') throw new ServiceError('This result is already submitted and can no longer be changed.', 409)
  if (body.submit !== undefined && typeof body.submit !== 'boolean') throw bad('submit', 'submit must be true or false.')
  if (body.report === undefined && body.submit !== true) throw bad('report', 'Enter the result.')

  const report = (body.report === undefined ? (doc.report ?? {}) : parseReport(body.report, doc.report ?? {})) as Record<string, any>
  const status: TestStatus = body.submit === true ? 'report_ready' : 'conducted'
  const data: Record<string, any> = { status, report: body.submit === true ? finishedReport(report) : report }
  if (doc.status === 'scheduled') data.conductedAt = new Date().toISOString()
  if (status !== doc.status) data.history = [...(Array.isArray(doc.history) ? doc.history : []), note(status, user, 'Entered by the allocated teacher')]

  await (payload as any).update({ collection: 'enquiry-tests', id, data, overrideAccess: true })
  return serializeForTester(await load(payload, id))
}

/** Active teachers who can be allocated to take a physical test. */
export async function listTesters(payload: Payload) {
  const res = await (payload as any).find({
    collection: 'users',
    where: { and: [{ status: { equals: 'active' } }, { role: { equals: 'teacher' } }] },
    limit: 200,
    depth: 0,
    overrideAccess: true,
  })
  const users = res.docs as Record<string, any>[]
  const profiles = await (payload as any).find({
    collection: 'teacher-profiles',
    where: { user: { in: users.map((u) => u.id) } },
    limit: 200,
    depth: 0,
    overrideAccess: true,
  })
  const nameByUser = new Map<number, string>()
  for (const p of profiles.docs as Record<string, any>[]) {
    const uid = extractRelationId(p.user)
    if (typeof uid === 'number') nameByUser.set(uid, p.name)
  }
  return users.map((u) => ({ id: u.id, email: u.email, role: u.role, name: nameByUser.get(u.id) || String(u.email).split('@')[0] }))
}

function buildPaymentShareData(doc: Record<string, any>, request?: Request) {
  const token = String(doc.payment?.paymentToken || '')
  const paymentUrl = `${getPublicWebBaseUrl(request)}/pay/test/${token}`
  const enquiry = doc.studentEnquiry && typeof doc.studentEnquiry === 'object' ? doc.studentEnquiry : null
  const studentName = enquiry?.name ? String(enquiry.name) : 'Student'
  const studentClass = enquiry?.studentClass ? ` (${enquiry.studentClass})` : ''
  const modeLabel = doc.mode === 'physical' ? 'Home Visit (Physical)' : 'Online (Digital)'
  const fee = Number(doc.fee || 0)
  const whatsappMessage = [
    `*Wellfind Academic - Assessment Test Fee*`,
    ``,
    `Namaste *${studentName}*,`,
    `Your *${modeLabel} Assessment Test* is ready for payment.`,
    `- *Student:* ${studentName}${studentClass}`,
    `- *Test Mode:* ${modeLabel}`,
    `- *Test Fee:* Rs. ${fee}`,
    ``,
    `*Pay Securely Here:*`,
    paymentUrl,
    ``,
    `_Once paid, our team will confirm your test schedule._`,
  ].join('\n')
  const phone = normalizeWhatsappPhone(enquiry?.phoneNumber)
  const whatsappUrl = phone ? `https://wa.me/${phone}?text=${encodeURIComponent(whatsappMessage)}` : `https://wa.me/?text=${encodeURIComponent(whatsappMessage)}`
  return { paymentToken: token, paymentUrl, whatsappMessage, whatsappUrl }
}

/** Generate (or reuse) a public payment link and WhatsApp message for an enquiry test. */
export async function createTestPaymentLink(payload: Payload, id: number, admin: AuthUserRecord, request?: Request) {
  const doc = await load(payload, id)
  if (doc.status === 'cancelled') throw new ServiceError('Cannot create a payment link for a cancelled test.', 409)
  if (doc.payment?.status === 'paid' || doc.payment?.status === 'waived') {
    throw new ServiceError('This test payment is already settled.', 409)
  }

  let token = typeof doc.payment?.paymentToken === 'string' && doc.payment.paymentToken.trim() ? doc.payment.paymentToken.trim() : ''
  if (!token) {
    token = randomBytes(16).toString('hex')
    await (payload as any).update({
      collection: 'enquiry-tests',
      id,
      data: {
        payment: { ...(doc.payment ?? {}), paymentToken: token },
        history: [...(Array.isArray(doc.history) ? doc.history : []), note('payment_link_created', admin, 'Payment link generated for WhatsApp')],
      },
      overrideAccess: true,
    })
  }

  const fresh = await load(payload, id)
  return { test: serializeTest(fresh), ...buildPaymentShareData(fresh, request) }
}

export function serializePublicTestPayment(doc: Record<string, any>) {
  const enquiry = doc.studentEnquiry && typeof doc.studentEnquiry === 'object' ? doc.studentEnquiry : null
  const { keyId } = getRazorpayConfig()
  return {
    id: doc.id,
    mode: doc.mode as TestMode,
    fee: Number(doc.fee || 0),
    status: doc.status as TestStatus,
    paymentStatus: (doc.payment?.status ?? 'pending') as string,
    gatewayMode: keyId?.startsWith('rzp_test_') ? 'test' : 'live',
    paidAt: doc.payment?.paidAt ?? null,
    paymentReference: doc.payment?.reference ?? null,
    scheduledAt: doc.scheduledAt ?? null,
    student: enquiry
      ? {
          name: enquiry.name,
          studentClass: enquiry.studentClass,
          subjects: extractSubjectNames(enquiry.subjects),
          locality: enquiry.locality,
        }
      : null,
  }
}

async function findTestByToken(payload: Payload, token: string): Promise<Record<string, any>> {
  const clean = token.trim()
  if (!/^[a-f0-9]{16,64}$/i.test(clean)) throw new ServiceError('Payment link not found.', 404)
  const res = await (payload as any).find({
    collection: 'enquiry-tests',
    where: { 'payment.paymentToken': { equals: clean } },
    limit: 1,
    depth: 1,
    overrideAccess: true,
  })
  const doc = res.docs?.[0] as Record<string, any> | undefined
  if (!doc) throw new ServiceError('Payment link not found or expired.', 404)
  return doc
}

export async function getPublicTestPayment(payload: Payload, token: string) {
  return serializePublicTestPayment(await findTestByToken(payload, token))
}

export async function createPublicTestPaymentOrder(payload: Payload, token: string) {
  const doc = await findTestByToken(payload, token)
  if (doc.status === 'cancelled') throw new ServiceError('This test has been cancelled.', 409)
  if (doc.payment?.status === 'paid' || doc.payment?.status === 'waived') {
    throw new ServiceError('This test fee is already paid.', 409)
  }

  const { keyId, keySecret } = getRazorpayConfig()
  if (!keyId || !keySecret) throw new ServiceError('Online payment gateway is not configured.', 503)

  const amountPaise = Math.round(Number(doc.fee || 0) * 100)
  if (amountPaise <= 0) throw new ServiceError('Invalid test fee amount.', 400)

  const order = await createOrder({
    amountPaise,
    receipt: `test_${doc.id}_${Date.now()}`,
    notes: { kind: 'enquiry_test', testId: String(doc.id), paymentToken: token },
  })

  await (payload as any).update({
    collection: 'enquiry-tests',
    id: doc.id,
    data: { payment: { ...(doc.payment ?? {}), razorpayOrderId: order.id } },
    overrideAccess: true,
  })

  return {
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    keyId,
    test: serializePublicTestPayment(doc),
  }
}

async function markTestPaidInternal(payload: Payload, doc: Record<string, any>, paymentId: string, noteText: string) {
  if (doc.payment?.status === 'paid') return doc
  const now = new Date().toISOString()
  await (payload as any).update({
    collection: 'enquiry-tests',
    id: doc.id,
    data: {
      payment: {
        ...(doc.payment ?? {}),
        status: 'paid',
        paidAt: now,
        reference: paymentId.slice(0, 120),
        note: noteText.slice(0, 300),
      },
      history: [...(Array.isArray(doc.history) ? doc.history : []), { type: 'payment_paid', at: now, note: `${noteText} (${paymentId})`.slice(0, 290) }],
    },
    overrideAccess: true,
  })
  const fresh = await load(payload, doc.id)
  const isPhys = fresh.mode === 'physical'
  const feePaise = toPaise(fresh.fee)
  const testerPaise = typeof fresh.testerPayoutPaise === 'number'
    ? fresh.testerPayoutPaise
    : Math.round((feePaise * (isPhys ? 50 : 20)) / 100)
  await postLedgerEntry(payload, {
    idempotencyKey: `SYNC:ENQTEST:${fresh.id}`,
    transactionDate: now,
    transactionType: isPhys ? 'physical_assessment_collection' : 'online_assessment_collection',
    financialCategory: 'revenue',
    sourceModule: 'assessments',
    collectionMode: 'platform',
    debitAccountCode: 'RAZORPAY_CLEARING',
    creditAccountCode: 'REV_ASSESSMENT',
    grossAmountPaise: feePaise,
    directCostPaise: testerPaise,
    netAmountPaise: feePaise - testerPaise,
    paymentMethod: 'razorpay',
    paymentStatus: 'settled',
    referenceId: paymentId,
    description: `${isPhys ? 'Physical' : 'Online'} Assessment (#${fresh.id})`,
    enquiryTestId: fresh.id,
  }).catch(() => undefined)
  return fresh
}

export async function verifyPublicTestPayment(payload: Payload, token: string, body: Record<string, unknown>) {
  const orderId = typeof body.razorpay_order_id === 'string' ? body.razorpay_order_id.trim() : ''
  const paymentId = typeof body.razorpay_payment_id === 'string' ? body.razorpay_payment_id.trim() : ''
  const signature = typeof body.razorpay_signature === 'string' ? body.razorpay_signature.trim() : ''
  if (!orderId || !paymentId || !signature) {
    throw bad('razorpay_payment_id', 'razorpay_order_id, razorpay_payment_id and razorpay_signature are required.')
  }

  const doc = await findTestByToken(payload, token)
  if (doc.payment?.status === 'paid') {
    return { alreadyPaid: true, test: serializePublicTestPayment(doc) }
  }
  if (doc.payment?.razorpayOrderId && doc.payment.razorpayOrderId !== orderId) {
    throw bad('razorpay_order_id', 'Order does not match this test.')
  }
  if (!verifyCheckoutSignature(orderId, paymentId, signature)) {
    throw bad('razorpay_signature', 'Invalid payment signature.')
  }

  const amountPaise = Math.round(Number(doc.fee || 0) * 100)
  let rzpPayment = await fetchPayment(paymentId)
  if (rzpPayment.order_id && rzpPayment.order_id !== orderId) {
    throw bad('razorpay_order_id', 'Payment belongs to another order.')
  }
  if (rzpPayment.amount !== amountPaise) {
    throw bad('amount', 'Paid amount does not match test fee.')
  }
  if (rzpPayment.status === 'authorized') {
    rzpPayment = await capturePayment(paymentId, amountPaise)
  }
  if (rzpPayment.status !== 'captured') {
    throw new ServiceError(`Payment is ${rzpPayment.status}, not captured yet.`, 400)
  }

  const updated = await markTestPaidInternal(payload, doc, paymentId, 'Paid online via Razorpay')
  return { alreadyPaid: false, test: serializePublicTestPayment(updated) }
}

/** Handle Razorpay webhook events belonging to an enquiry test payment order. */
export async function handleEnquiryTestWebhookEvent(
  payload: Payload,
  orderId: string,
  eventType: string,
  entity?: RazorpayPayment,
): Promise<boolean> {
  const res = await (payload as any).find({
    collection: 'enquiry-tests',
    where: { 'payment.razorpayOrderId': { equals: orderId } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const doc = res.docs?.[0] as Record<string, any> | undefined
  if (!doc) return false

  const amountPaise = Math.round(Number(doc.fee || 0) * 100)
  if ((eventType === 'payment.captured' || eventType === 'order.paid') && entity) {
    if (entity.amount === amountPaise) {
      await markTestPaidInternal(payload, doc, entity.id, 'Paid online via Razorpay webhook')
    }
  } else if (eventType === 'payment.authorized' && entity) {
    if (entity.amount === amountPaise) {
      const captured = await capturePayment(entity.id, entity.amount).catch(() => null)
      if (captured?.status === 'captured') {
        await markTestPaidInternal(payload, doc, captured.id, 'Paid online via Razorpay webhook')
      }
    }
  }
  return true
}

/* -------------------- Teacher Online Link & Evaluation -------------------- */

/** Creates (once) the secure link + 4-digit PIN of an online test and returns what must be sent to the student. */
async function ensureOnlineLink(payload: Payload, doc: Record<string, any>, user: AuthUserRecord, request?: Request) {
  if (doc.mode !== 'digital') {
    throw new ServiceError('Online test link can only be generated for Online (Digital) tests.', 400)
  }
  if (!extractRelationId(doc.questionPaper)) {
    throw new ServiceError('No question paper is assigned to this test yet. Assign a question paper first.', 400)
  }

  const ot = (doc.onlineTest ?? {}) as Record<string, any>
  const token: string = ot.token || randomBytes(24).toString('hex')
  const accessPin: string = ot.accessPin || String(randomInt(1000, 10000))

  if (!ot.token || !ot.accessPin) {
    await (payload as any).update({
      collection: 'enquiry-tests',
      id: doc.id,
      data: {
        onlineTest: {
          ...ot,
          token,
          accessPin,
          generatedAt: ot.generatedAt || new Date().toISOString(),
          submissionStatus: ot.submissionStatus || 'not_started',
        },
        history: [...(Array.isArray(doc.history) ? doc.history : []), note('online_link_generated', user, `Generated by ${user.role === 'teacher' ? 'teacher' : 'staff'}`)],
      },
      overrideAccess: true,
    })
  }

  const enquiry = doc.studentEnquiry && typeof doc.studentEnquiry === 'object' ? doc.studentEnquiry : null
  const paper = doc.questionPaper && typeof doc.questionPaper === 'object' ? doc.questionPaper : null
  const window = onlineWindow(doc.scheduledAt, paper?.durationMinutes)
  const testUrl = `${getPublicWebBaseUrl(request)}/test/${token}`
  const when = window
    ? `${new Date(window.startsAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })} (${window.durationMinutes} minutes)`
    : 'To be confirmed'
  const whatsappMessage = [
    '*Wellfind Academic - Online Assessment Test*',
    '',
    `Namaste *${enquiry?.name ?? 'Student'}*,`,
    `Test time: *${when}*`,
    '',
    `Test link: ${testUrl}`,
    `Registered mobile: ${enquiry?.phoneNumber ?? ''}`,
    `Access PIN: ${accessPin}`,
    '',
    '_The test opens only at the test time and can be submitted once._',
  ].join('\n')

  return {
    token,
    accessPin,
    testUrl,
    studentPhone: enquiry?.phoneNumber ?? null,
    studentName: enquiry?.name ?? null,
    window,
    whatsappMessage,
    whatsappUrl: `https://wa.me/${normalizeWhatsappPhone(enquiry?.phoneNumber)}?text=${encodeURIComponent(whatsappMessage)}`,
  }
}

/** The allocated teacher gets the link of their own online test. */
export async function generateTesterOnlineLink(payload: Payload, user: AuthUserRecord, id: number, request?: Request) {
  return ensureOnlineLink(payload, await ownTest(payload, user, id), user, request)
}

/** Staff get the link of any booked online test, to send it to the student themselves. */
export async function generateStaffOnlineLink(payload: Payload, id: number, admin: AuthUserRecord, request?: Request) {
  const doc = await load(payload, id)
  if (!TEACHER_VISIBLE.includes(doc.status as TestStatus)) {
    throw new ServiceError('Schedule the test before creating its online link.', 409)
  }
  return ensureOnlineLink(payload, doc, admin, request)
}

async function loadTestByOnlineToken(payload: Payload, token: string) {
  const clean = String(token || '').trim()
  if (!/^[a-f0-9]{16,64}$/i.test(clean)) throw new ServiceError('Invalid online test link.', 400)
  const res = await (payload as any).find({
    collection: 'enquiry-tests',
    where: { 'onlineTest.token': { equals: clean } },
    limit: 1,
    depth: 1,
    overrideAccess: true,
  })
  const doc = res.docs?.[0] as Record<string, any> | undefined
  if (!doc) throw new ServiceError('Online test link not found or expired.', 404)
  return doc
}

async function verifyStudentCredentials(doc: Record<string, any>, phone: unknown, pin: unknown) {
  const key = String(doc.onlineTest?.token || doc.id)
  if (isLinkLocked(key)) throw new ServiceError('Too many wrong attempts. Try again after 15 minutes.', 429)
  const enquiry = doc.studentEnquiry && typeof doc.studentEnquiry === 'object' ? doc.studentEnquiry : null
  const expectedPhone = normalizePhone10(enquiry?.phoneNumber)
  const expectedPin = String(doc.onlineTest?.accessPin || '').trim()
  if (!expectedPhone || normalizePhone10(phone) !== expectedPhone || !expectedPin || String(pin || '').trim() !== expectedPin) {
    recordLinkFailure(key)
    throw new ServiceError('The mobile number or 4-digit PIN is not correct.', 403)
  }
  clearLinkFailures(key)
}

/** A cancelled or unbooked test cannot be opened or answered by the student. */
function assertOnlineTestBooked(doc: Record<string, any>) {
  if (doc.status === 'cancelled') throw new ServiceError('This test has been cancelled.', 409)
  if (!TEACHER_VISIBLE.includes(doc.status as TestStatus)) throw new ServiceError('This test is not scheduled right now.', 409)
}

/**
 * Public student verification: checks registered mobile + 4-digit PIN. The questions (without answer
 * keys) are returned only inside the test time window; before and after it only the window is returned.
 */
export async function verifyPublicOnlineTest(
  payload: Payload,
  token: string,
  phone: unknown,
  pin: unknown,
) {
  const doc = await loadTestByOnlineToken(payload, token)
  await verifyStudentCredentials(doc, phone, pin)
  assertOnlineTestBooked(doc)

  const qpId = extractRelationId(doc.questionPaper)
  if (!qpId) throw new ServiceError('Question paper is not attached to this test.', 400)
  const qpDoc = await (payload as any).findByID({
    collection: 'question-papers',
    id: qpId,
    depth: 0,
    disableErrors: true,
    overrideAccess: true,
  })
  if (!qpDoc) throw new ServiceError('Question paper not found.', 404)

  const ot = (doc.onlineTest ?? {}) as Record<string, any>
  const submitted = ot.submissionStatus === 'submitted'
  const window = onlineWindow(doc.scheduledAt, qpDoc.durationMinutes)
  if (!window) throw new ServiceError('The test time is not set yet.', 409)
  // A result entered by hand closes the link too.
  const state = doc.status === 'report_ready' ? 'expired' : window.state
  const open = !submitted && state === 'open'

  if (open && (ot.submissionStatus || 'not_started') === 'not_started') {
    await (payload as any).update({
      collection: 'enquiry-tests',
      id: doc.id,
      data: {
        onlineTest: {
          ...ot,
          startedAt: new Date().toISOString(),
          submissionStatus: 'in_progress',
        },
      },
      overrideAccess: true,
    })
  }

  const enquiry = doc.studentEnquiry && typeof doc.studentEnquiry === 'object' ? doc.studentEnquiry : null
  const paper = serializeQuestionPaperDoc(qpDoc, true)!
  return {
    test: {
      id: doc.id,
      mode: doc.mode,
      studentName: enquiry?.name ?? 'Student',
      studentClass: enquiry?.studentClass ?? '',
      submissionStatus: submitted ? 'submitted' : open ? 'in_progress' : (ot.submissionStatus ?? 'not_started'),
      submittedAt: ot.submittedAt ?? null,
      objectiveScore: ot.objectiveScore ?? null,
      totalScore: ot.totalScore ?? null,
      maxScore: ot.maxScore ?? null,
    },
    window: { ...window, state },
    paper: open ? paper : { ...paper, instructions: '', sections: [] },
  }
}

/** Public student submission: immutable once submitted; auto-grades Objective questions server-side. */
export async function submitPublicOnlineTest(
  payload: Payload,
  token: string,
  phone: unknown,
  pin: unknown,
  answersInput: unknown,
) {
  const doc = await loadTestByOnlineToken(payload, token)
  await verifyStudentCredentials(doc, phone, pin)

  const ot = (doc.onlineTest ?? {}) as Record<string, any>
  if (ot.submissionStatus === 'submitted') {
    throw new ServiceError('This test has already been submitted and is locked.', 409)
  }
  assertOnlineTestBooked(doc)
  if (doc.status === 'report_ready') throw new ServiceError('The result of this test is already final.', 409)

  const qpId = extractRelationId(doc.questionPaper)
  if (!qpId) throw new ServiceError('Question paper not found.', 404)
  const qpDoc = await (payload as any).findByID({
    collection: 'question-papers',
    id: qpId,
    depth: 0,
    disableErrors: true,
    overrideAccess: true,
  })
  if (!qpDoc) throw new ServiceError('Question paper not found.', 404)

  const window = onlineWindow(doc.scheduledAt, qpDoc.durationMinutes)
  if (!window || window.state === 'not_started') throw new ServiceError('This test has not started yet.', 409)
  if (Date.now() > new Date(window.endsAt).getTime() + SUBMIT_GRACE_MS) {
    throw new ServiceError('The test time is over. This test has expired.', 410)
  }

  const answers = answersInput && typeof answersInput === 'object' && !Array.isArray(answersInput)
    ? (answersInput as Record<string, any>)
    : {}

  const { objectiveScore, maxScore, hasSubjective } = gradeOnlineAnswers(qpDoc.sections, answers)

  const nowIso = new Date().toISOString()
  await (payload as any).update({
    collection: 'enquiry-tests',
    id: doc.id,
    data: {
      status: 'conducted',
      conductedAt: doc.conductedAt || nowIso,
      onlineTest: {
        ...ot,
        submittedAt: nowIso,
        submissionStatus: 'submitted',
        answers,
        objectiveScore,
        subjectiveScore: hasSubjective ? null : 0,
        totalScore: hasSubjective ? null : objectiveScore,
        maxScore,
      },
      history: [...(Array.isArray(doc.history) ? doc.history : []), { type: 'online_submitted', at: nowIso, note: `Submitted by student (Objective: ${objectiveScore}/${maxScore})` }],
    },
    overrideAccess: true,
  })

  return {
    submitted: true,
    submittedAt: nowIso,
    objectiveScore,
    maxScore,
    hasSubjective,
  }
}

/**
 * Teacher evaluates a submitted online test:
 * - Student's submitted answers & objective MCQ marks are strictly READ-ONLY.
 * - Teacher can only enter marks for Subjective questions (or directly finalize if Objective-only).
 */
export async function evaluateTesterOnlineSubmission(
  payload: Payload,
  user: AuthUserRecord,
  id: number,
  body: Record<string, unknown>,
) {
  const doc = await ownTest(payload, user, id)
  if (doc.status === 'report_ready') {
    throw new ServiceError('This test report is already finalized and locked.', 409)
  }
  const ot = (doc.onlineTest ?? {}) as Record<string, any>
  if (ot.submissionStatus !== 'submitted') {
    throw new ServiceError('Student has not submitted the online test yet.', 400)
  }

  const qpId = extractRelationId(doc.questionPaper)
  const qpDoc = qpId
    ? await (payload as any).findByID({ collection: 'question-papers', id: qpId, depth: 0, disableErrors: true, overrideAccess: true })
    : null

  const rawMarks = body.subjectiveMarks && typeof body.subjectiveMarks === 'object'
    ? (body.subjectiveMarks as Record<string, unknown>)
    : {}
  const subjectiveMarks: Record<string, number> = {}
  let subjectiveScore = 0

  if (qpDoc && Array.isArray(qpDoc.sections)) {
    qpDoc.sections.forEach((sec: any, sIdx: number) => {
      const qs = Array.isArray(sec?.questions) ? sec.questions : []
      qs.forEach((q: any, qIdx: number) => {
        const isSubj =
          q?.questionType === 'subjective' ||
          ['short_answer', 'long_answer', 'practical'].includes(q?.subType || q?.pattern)
        if (!isSubj) return
        const key = `${sIdx}_${qIdx}`
        const maxQ = Math.max(0, Number(q?.marks || 0))
        const val = Number(rawMarks[key] ?? ot.subjectiveMarks?.[key] ?? 0)
        const clamped = Number.isFinite(val) ? Math.max(0, Math.min(maxQ, val)) : 0
        subjectiveMarks[key] = clamped
        subjectiveScore += clamped
      })
    })
  }

  const objectiveScore = Number(ot.objectiveScore || 0)
  const totalScore = Number((objectiveScore + subjectiveScore).toFixed(2))
  const finalize = body.submit === true
  const baseReport = (doc.report ?? {}) as Record<string, any>
  const parsedReport = body.report !== undefined ? parseReport(body.report, baseReport) : baseReport
  const nextStatus: TestStatus = finalize ? 'report_ready' : 'conducted'

  await (payload as any).update({
    collection: 'enquiry-tests',
    id,
    data: {
      status: nextStatus,
      report: finalize ? finishedReport(parsedReport) : parsedReport,
      onlineTest: {
        ...ot,
        subjectiveMarks,
        subjectiveScore,
        totalScore,
      },
      ...(finalize
        ? {
            history: [
              ...(Array.isArray(doc.history) ? doc.history : []),
              note('report_ready', user, `Online test evaluated (${totalScore}/${ot.maxScore || 100})`),
            ],
          }
        : {}),
    },
    overrideAccess: true,
  })

  return serializeForTester(await load(payload, id))
}

/* ------------------------- Class-wise assign & schedule ------------------------- */

const sameClass = (a: unknown, b: unknown) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase()
const paperFitsClass = (paperClass: unknown, studentClass: unknown) => sameClass(paperClass, 'All Classes') || sameClass(paperClass, studentClass)

async function activeTestsByEnquiry(payload: Payload, enquiryIds: number[]) {
  const byEnquiry = new Map<number, Record<string, any>>()
  if (!enquiryIds.length) return byEnquiry
  const res = await (payload as any).find({
    collection: 'enquiry-tests',
    where: { and: [{ studentEnquiry: { in: enquiryIds } }, { status: { not_equals: 'cancelled' } }] },
    limit: 1000,
    depth: 0,
    overrideAccess: true,
  })
  for (const t of res.docs as Record<string, any>[]) {
    const id = extractRelationId(t.studentEnquiry)
    if (typeof id === 'number') byEnquiry.set(id, t)
  }
  return byEnquiry
}

/** Students who can be given a test now, optionally of one class, with their current test (if any). */
export async function listAssignCandidates(payload: Payload, sp: URLSearchParams) {
  const wanted = sp.get('class')?.trim()
  const res = await (payload as any).find({
    collection: 'student-enquiries',
    where: { enquiryStatus: { in: ENQUIRY_STATUSES_FOR_TEST } },
    sort: 'name',
    limit: 500,
    depth: 0,
    overrideAccess: true,
  })
  const students = (res.docs as Record<string, any>[]).filter(
    (e) => !isKidsClass(e.studentClass) && (!wanted || sameClass(wanted, 'All Classes') || sameClass(wanted, e.studentClass)),
  )
  const tests = await activeTestsByEnquiry(payload, students.map((e) => e.id))
  return {
    docs: students.map((e) => {
      const t = tests.get(e.id)
      return {
        studentEnquiryId: e.id as number,
        name: e.name as string,
        phoneNumber: e.phoneNumber as string,
        studentClass: e.studentClass as string,
        locality: e.locality ?? null,
        venue: t?.venue || e.testVenue || '',
        test: t
          ? { id: t.id, mode: t.mode, status: t.status, paymentStatus: t.payment?.status ?? 'pending', scheduledAt: t.scheduledAt ?? null }
          : null,
      }
    }),
    fees: getTestFees(),
  }
}

type AssignOutcome = 'scheduled' | 'awaiting_payment' | 'failed'

/**
 * Assigns one published question paper, a teacher and a time to many students at once. A test is
 * requested for a student who has none. A test whose fee is still pending keeps the booking details and
 * stays `requested` (unless `waivePayment`), so nothing is scheduled without payment.
 */
export async function assignQuestionPaper(payload: Payload, body: Record<string, unknown>, admin: AuthUserRecord) {
  const mode = body.mode as TestMode
  if (!(testModes as readonly string[]).includes(mode)) throw bad('mode', "mode must be 'physical' or 'digital'.")
  const paperId = parsePositiveIntId(String(body.questionPaper ?? ''))
  if (!paperId) throw bad('questionPaper', 'Choose a question paper.')
  const paper = await (payload as any).findByID({ collection: 'question-papers', id: paperId, depth: 0, disableErrors: true, overrideAccess: true })
  if (!paper) throw bad('questionPaper', 'Question paper not found.')
  if (paper.status !== 'published') throw bad('questionPaper', 'Only a published question paper can be assigned.')
  if (paper.testCategory === 'academic') throw bad('questionPaper', 'Academic papers are given to teachers; only a Growth Check-up paper can be booked for an admission test.')
  if (paper.mode !== 'both' && paper.mode !== mode) throw bad('questionPaper', `This paper is only for ${paper.mode === 'digital' ? 'online' : 'offline'} tests.`)

  const testerId = parsePositiveIntId(String(body.tester ?? ''))
  if (!testerId) throw bad('tester', 'Allocate a teacher.')
  const tester = await (payload as any).findByID({ collection: 'users', id: testerId, depth: 0, disableErrors: true, overrideAccess: true })
  if (!tester || tester.role !== 'teacher' || tester.status !== 'active') throw bad('tester', 'Choose an active teacher account.')

  const at = typeof body.scheduledAt === 'string' ? Date.parse(body.scheduledAt) : NaN
  if (Number.isNaN(at)) throw bad('scheduledAt', 'Choose a date and time.')
  if (at < Date.now() - 5 * 60 * 1000) throw bad('scheduledAt', 'The test time cannot be in the past.')
  const scheduledAt = new Date(at).toISOString()

  const students = Array.isArray(body.students) ? (body.students as Record<string, unknown>[]) : []
  if (students.length < 1 || students.length > 100) throw bad('students', 'Select 1 to 100 students.')
  const schedulingNote = typeof body.schedulingNote === 'string' ? body.schedulingNote : undefined

  const results: { studentEnquiryId: number | null; name: string | null; testId: number | null; outcome: AssignOutcome; message: string | null }[] = []
  const seen = new Set<number>()

  for (const row of students) {
    const enquiryId = parsePositiveIntId(String(row?.studentEnquiryId ?? ''))
    if (enquiryId && seen.has(enquiryId)) continue
    if (enquiryId) seen.add(enquiryId)
    let name: string | null = null
    let testId: number | null = null
    try {
      if (!enquiryId) throw bad('students', 'Invalid student.')
      const enquiry = await (payload as any).findByID({ collection: 'student-enquiries', id: enquiryId, depth: 0, disableErrors: true, overrideAccess: true })
      if (!enquiry) throw new ServiceError('Student enquiry not found.', 404)
      name = enquiry.name
      if (!paperFitsClass(paper.studentClass, enquiry.studentClass)) throw bad('questionPaper', `The paper is for ${paper.studentClass}, the student is in ${enquiry.studentClass}.`)
      const venue = typeof row.venue === 'string' ? row.venue.trim() : ''

      let test: Record<string, any> | undefined = (await activeTestsByEnquiry(payload, [enquiryId])).get(enquiryId)
      if (test && test.status !== 'requested' && test.status !== 'scheduled') throw new ServiceError('The test of this student is already conducted.', 409)
      if (test && test.mode !== mode) throw new ServiceError(`This student already has an ${test.mode === 'digital' ? 'online' : 'offline'} test.`, 409)
      if (mode === 'physical' && !venue && !String(test?.venue || '').trim()) throw bad('venue', 'Add the address where the test will be held.')
      if (!test) test = (await createTest(payload, { studentEnquiryId: enquiryId, mode }, admin)) as Record<string, any>
      testId = test.id as number

      const paymentStatus = String(test.payment?.status ?? 'pending')
      const waive = body.waivePayment === true && paymentStatus === 'pending'
      const payOk = waive || ['paid', 'waived'].includes(paymentStatus)
      const saved = await updateTest(
        payload,
        testId,
        {
          questionPaper: paperId,
          tester: testerId,
          scheduledAt,
          ...(venue ? { venue } : {}),
          ...(schedulingNote !== undefined ? { schedulingNote } : {}),
          ...(waive ? { paymentStatus: 'waived', paymentNote: 'Waived while assigning the test' } : {}),
          ...(payOk && test.status === 'requested' ? { status: 'scheduled' } : {}),
        },
        admin,
      )
      const done = saved.status === 'scheduled'
      results.push({ studentEnquiryId: enquiryId, name, testId, outcome: done ? 'scheduled' : 'awaiting_payment', message: done ? null : 'Saved. Schedule it after the fee is paid or waived.' })
    } catch (err) {
      if (!(err instanceof ServiceError)) console.error('Could not assign a test.', err)
      results.push({ studentEnquiryId: enquiryId, name, testId, outcome: 'failed', message: err instanceof ServiceError ? err.message : 'Could not assign the test.' })
    }
  }

  const count = (o: AssignOutcome) => results.filter((r) => r.outcome === o).length
  return { results, scheduled: count('scheduled'), awaitingPayment: count('awaiting_payment'), failed: count('failed') }
}
