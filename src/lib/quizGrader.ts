export interface ExtractedMcq {
  id: string
  prompt: string
  options: string[]
  answer: string
  marks: number
}

export interface SanitizedMcq {
  id: string
  prompt: string
  options: string[]
  marks: number
}

export interface QuizAnswerInput {
  questionId: string
  selectedOption: string
}

export interface GradedQuestionReview {
  questionId: string
  prompt: string
  selectedOption: string
  correctAnswer: string
  isCorrect: boolean
  marks: number
  awardedMarks: number
}

export interface QuizGradeResult {
  score: number
  totalMarks: number
  percentage: number
  correctCount: number
  wrongCount: number
  breakdown: GradedQuestionReview[]
}

function resolveCorrectAnswer(q: any, options: string[]): string {
  const raw = q?.answer ?? q?.correctAnswer ?? q?.correctOption ?? q?.answerKey ?? ''
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw < options.length) {
    return options[raw]
  }
  const str = String(raw).trim()
  if (/^\d+$/.test(str)) {
    const idx = Number(str)
    if (idx >= 0 && idx < options.length && !options.includes(str)) {
      return options[idx]
    }
  }
  return str
}

/**
 * Extracts MCQ questions from a Payload `question-papers.sections` JSON array.
 * Handles both `{ text, options, answer }` and `{ prompt, options, correctAnswer }`.
 */
export function extractMcqQuestions(sections: unknown): ExtractedMcq[] {
  if (!Array.isArray(sections)) return []
  const out: ExtractedMcq[] = []
  let seq = 0

  for (const sec of sections as any[]) {
    const qList = Array.isArray(sec?.questions) ? sec.questions : []
    for (const q of qList) {
      const type = String(q?.type ?? 'mcq').toLowerCase()
      if (type !== 'mcq' && type !== 'single' && type !== 'true_false') continue
      const options = Array.isArray(q?.options)
        ? q.options.map((o: any) => String(typeof o === 'string' ? o : (o?.text ?? o?.label ?? '')).trim()).filter(Boolean)
        : []
      const prompt = String(q?.text ?? q?.prompt ?? q?.question ?? '').trim()
      if (!prompt || options.length < 2) continue
      seq += 1
      const id = String(q?.id || `q-${seq}`)
      const answer = resolveCorrectAnswer(q, options)
      const marks = Number(q?.marks) > 0 ? Number(q.marks) : 1
      out.push({ id, prompt, options, answer, marks })
    }
  }

  return out
}

/** Strictly strips answer keys and explanations before sending to the client. */
export function sanitizeQuizQuestions(questions: ExtractedMcq[]): SanitizedMcq[] {
  return questions.map(({ id, prompt, options, marks }) => ({
    id,
    prompt,
    options,
    marks,
  }))
}

/** Grades a student's MCQ submission strictly server-side. */
export function gradeQuizSubmission(
  questions: ExtractedMcq[],
  answers: QuizAnswerInput[],
): QuizGradeResult {
  const answerMap = new Map<string, string>()
  for (const a of answers ?? []) {
    if (a?.questionId) {
      answerMap.set(String(a.questionId), String(a.selectedOption ?? '').trim())
    }
  }

  let score = 0
  let totalMarks = 0
  let correctCount = 0
  let wrongCount = 0
  const breakdown: GradedQuestionReview[] = []

  for (const q of questions) {
    const selectedOption = answerMap.get(q.id) ?? ''
    const isCorrect = Boolean(q.answer) && selectedOption.toLowerCase() === q.answer.toLowerCase()
    totalMarks += q.marks
    if (isCorrect) {
      score += q.marks
      correctCount += 1
    } else {
      wrongCount += 1
    }
    breakdown.push({
      questionId: q.id,
      prompt: q.prompt,
      selectedOption,
      correctAnswer: q.answer,
      isCorrect,
      marks: q.marks,
      awardedMarks: isCorrect ? q.marks : 0,
    })
  }

  const percentage = totalMarks > 0 ? Math.round((score / totalMarks) * 1000) / 10 : 0
  return {
    score,
    totalMarks,
    percentage,
    correctCount,
    wrongCount,
    breakdown,
  }
}
