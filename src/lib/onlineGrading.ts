/** Marking of an online test. Answers are keyed `${sectionIndex}_${questionIndex}`. */

export const isSubjectiveQuestion = (q: any) =>
  q?.questionType === 'subjective' || ['short_answer', 'long_answer', 'practical'].includes(q?.subType || q?.pattern)

export function paperQuestions(sections: unknown) {
  const list: { key: string; question: Record<string, any>; marks: number; subjective: boolean }[] = []
  ;(Array.isArray(sections) ? sections : []).forEach((sec: any, sIdx: number) => {
    ;(Array.isArray(sec?.questions) ? sec.questions : []).forEach((q: any, qIdx: number) => {
      list.push({ key: `${sIdx}_${qIdx}`, question: q, marks: Math.max(0, Number(q?.marks || 0)), subjective: isSubjectiveQuestion(q) })
    })
  })
  return list
}

/** Marks the objective questions: full marks only when exactly the correct options are chosen. */
export function gradeOnlineAnswers(sections: unknown, answers: Record<string, any>) {
  let objectiveScore = 0
  let maxScore = 0
  let hasSubjective = false
  for (const { key, question, marks, subjective } of paperQuestions(sections)) {
    maxScore += marks
    if (subjective) {
      hasSubjective = true
      continue
    }
    const expected = Array.isArray(question?.correctOptions) ? [...question.correctOptions].map(Number).sort() : []
    if (expected.length === 0) continue
    const given = answers[key]
    const chosen = Array.isArray(given)
      ? given.map(Number).filter((n) => Number.isInteger(n)).sort()
      : Number.isInteger(Number(given)) && given !== '' && given !== null && given !== undefined
        ? [Number(given)]
        : []
    if (chosen.length === expected.length && chosen.every((v, i) => v === expected[i])) objectiveScore += marks
  }
  return { objectiveScore, maxScore, hasSubjective }
}
