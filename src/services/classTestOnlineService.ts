import { randomBytes, randomInt } from 'crypto'
import type { Payload } from 'payload'
import { gradeOnlineAnswers } from '@/lib/onlineGrading'
import { clearLinkFailures, isLinkLocked, onlineWindow, recordLinkFailure, SUBMIT_GRACE_MS } from '@/lib/onlineTestWindow'
import { normalizePhone10, normalizeWhatsappPhone } from '@/lib/phone'
import { extractRelationId } from '@/lib/studentValidation'
import { serializeQuestionPaperDoc } from '@/services/enquiryTestService'
import { pushOnlineTestSubmitted } from '@/services/pushEvents'
import { ServiceError } from '@/services/studentService'

/**
 * Online class tests: one `allocation-work` row per student with its own link and PIN. The public
 * test page uses the same request and response shape as the online Growth Check-up.
 */

export const newOnlineCredentials = () => ({ onlineToken: randomBytes(24).toString('hex'), onlinePin: String(randomInt(1000, 10000)) })

/** What the teacher sends to the student. */
export function classTestLink(work: Record<string, any>, student: { name?: string; phoneNumber?: string }, paper: Record<string, any>, baseUrl: string) {
  const window = onlineWindow(work.scheduledAt, paper.durationMinutes)
  const testUrl = `${baseUrl}/test/${work.onlineToken}`
  const when = window
    ? `${new Date(window.startsAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })} (${window.durationMinutes} minutes)`
    : 'To be confirmed'
  const message = [
    '*Wellfind Academic - Online Class Test*',
    '',
    `Namaste *${student.name ?? 'Student'}*,`,
    `Test: *${work.title}*`,
    `Test time: *${when}*`,
    '',
    `Test link: ${testUrl}`,
    `Registered mobile: ${student.phoneNumber ?? ''}`,
    `Access PIN: ${work.onlinePin}`,
    '',
    '_The test opens only at the test time and can be submitted once._',
  ].join('\n')
  return {
    testUrl,
    accessPin: work.onlinePin as string,
    studentPhone: student.phoneNumber ?? null,
    window,
    whatsappUrl: `https://wa.me/${normalizeWhatsappPhone(student.phoneNumber)}?text=${encodeURIComponent(message)}`,
  }
}

export async function findClassTestByToken(payload: Payload, token: string) {
  const clean = String(token || '').trim()
  if (!/^[a-f0-9]{16,64}$/i.test(clean)) return null
  const res = await (payload as any).find({ collection: 'allocation-work', where: { onlineToken: { equals: clean } }, limit: 1, depth: 0, overrideAccess: true })
  return (res.docs?.[0] as Record<string, any> | undefined) ?? null
}

/** Checks the link lock, the student's mobile and PIN, and that the test can still be taken. */
async function open(payload: Payload, work: Record<string, any>, phone: unknown, pin: unknown) {
  const key = String(work.onlineToken)
  if (isLinkLocked(key)) throw new ServiceError('Too many wrong attempts. Try again after 15 minutes.', 429)
  const allocation = (await (payload as any).findByID({ collection: 'teacher-allocations', id: extractRelationId(work.allocation), depth: 1, disableErrors: true, overrideAccess: true })) as Record<string, any> | null
  const student = (allocation?.student && typeof allocation.student === 'object' ? allocation.student : null) as Record<string, any> | null
  const expectedPhone = normalizePhone10(student?.phoneNumber)
  if (!expectedPhone || normalizePhone10(phone) !== expectedPhone || String(pin || '').trim() !== String(work.onlinePin || '')) {
    recordLinkFailure(key)
    throw new ServiceError('The mobile number or 4-digit PIN is not correct.', 403)
  }
  clearLinkFailures(key)
  if (!allocation || (allocation.status !== 'accepted' && allocation.status !== 'active')) {
    throw new ServiceError('This test is not scheduled right now.', 409)
  }
  const paperId = extractRelationId(work.questionPaper)
  const paper = paperId
    ? ((await (payload as any).findByID({ collection: 'question-papers', id: paperId, depth: 0, disableErrors: true, overrideAccess: true })) as Record<string, any> | null)
    : null
  if (!paper) throw new ServiceError('Question paper not found.', 404)
  return { allocation, student: student!, paper }
}

export async function verifyClassTest(payload: Payload, work: Record<string, any>, phone: unknown, pin: unknown) {
  const { student, paper } = await open(payload, work, phone, pin)
  const window = onlineWindow(work.scheduledAt, paper.durationMinutes)
  if (!window) throw new ServiceError('The test time is not set yet.', 409)
  const submitted = Boolean(work.answers)
  // Marks entered by the teacher (or "missed") close the link too.
  const closed = !submitted && (work.status === 'graded' || work.status === 'missed')
  const state = closed ? 'expired' : window.state
  const isOpen = !submitted && state === 'open'
  if (isOpen && !work.onlineStartedAt) {
    await (payload as any).update({ collection: 'allocation-work', id: work.id, data: { onlineStartedAt: new Date().toISOString() }, overrideAccess: true })
  }
  const view = serializeQuestionPaperDoc(paper, true)!
  return {
    test: {
      id: work.id,
      mode: 'digital',
      studentName: student.name ?? 'Student',
      studentClass: student.studentClass ?? '',
      submissionStatus: submitted ? 'submitted' : isOpen ? 'in_progress' : 'not_started',
      submittedAt: submitted ? (work.submittedAt ?? null) : null,
      objectiveScore: work.objectiveScore ?? null,
      totalScore: work.marks ?? null,
      maxScore: work.maxMarks ?? null,
    },
    window: { ...window, state },
    paper: isOpen ? view : { ...view, instructions: '', sections: [] },
  }
}

/** One submission only. An objective-only paper is marked and recorded at once. */
export async function submitClassTest(payload: Payload, work: Record<string, any>, phone: unknown, pin: unknown, answersInput: unknown) {
  const { allocation, student, paper } = await open(payload, work, phone, pin)
  if (work.answers) throw new ServiceError('This test has already been submitted and is locked.', 409)
  if (work.status === 'graded' || work.status === 'missed') throw new ServiceError('The result of this test is already final.', 409)
  const window = onlineWindow(work.scheduledAt, paper.durationMinutes)
  if (!window || window.state === 'not_started') throw new ServiceError('This test has not started yet.', 409)
  if (Date.now() > new Date(window.endsAt).getTime() + SUBMIT_GRACE_MS) throw new ServiceError('The test time is over. This test has expired.', 410)

  const answers = answersInput && typeof answersInput === 'object' && !Array.isArray(answersInput) ? (answersInput as Record<string, any>) : {}
  const { objectiveScore, maxScore, hasSubjective } = gradeOnlineAnswers(paper.sections, answers)
  const now = new Date().toISOString()
  await (payload as any).update({
    collection: 'allocation-work',
    id: work.id,
    data: {
      answers,
      objectiveScore,
      maxMarks: Math.max(1, maxScore),
      submittedAt: now,
      ...(hasSubjective ? { status: 'submitted' } : { status: 'graded', marks: objectiveScore, gradedAt: now }),
    },
    overrideAccess: true,
  })

  const profile = (await (payload as any).findByID({ collection: 'teacher-profiles', id: extractRelationId(allocation.teacher), depth: 0, disableErrors: true, overrideAccess: true })) as Record<string, any> | null
  const teacherUser = extractRelationId(profile?.user)
  if (typeof teacherUser === 'number') pushOnlineTestSubmitted(payload, teacherUser, { id: work.id, title: work.title, studentName: student.name ?? 'Student' })
  return { submitted: true, submittedAt: now, objectiveScore, maxScore, hasSubjective }
}
