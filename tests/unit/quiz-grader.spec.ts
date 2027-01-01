import { describe, expect, it } from 'vitest'
import {
  extractMcqQuestions,
  gradeQuizSubmission,
  sanitizeQuizQuestions,
} from '@/lib/quizGrader'

const SAMPLE_SECTIONS = [
  {
    title: 'MCQs',
    questions: [
      { id: 'q1', type: 'mcq', text: '2 + 2 = ?', options: ['3', '4', '5'], answer: '4', marks: 2 },
      { id: 'q2', type: 'mcq', prompt: 'Right angle?', options: ['45°', '90°', '180°'], correctAnswer: '90°', marks: 2 },
      { id: 'q3', type: 'short', text: 'Explain photosynthesis', answer: 'Plants make food', marks: 5 },
    ],
  },
]

describe('quizGrader helpers', () => {
  it('extracts only MCQ questions and strips answer keys in sanitized output', () => {
    const mcqs = extractMcqQuestions(SAMPLE_SECTIONS)
    expect(mcqs).toHaveLength(2)

    const safe = sanitizeQuizQuestions(mcqs)
    expect(safe).toEqual([
      { id: 'q1', prompt: '2 + 2 = ?', options: ['3', '4', '5'], marks: 2 },
      { id: 'q2', prompt: 'Right angle?', options: ['45°', '90°', '180°'], marks: 2 },
    ])
    expect('answer' in safe[0]).toBe(false)
    expect('correctAnswer' in safe[1]).toBe(false)
  })

  it('auto-grades submissions accurately and computes percentage', () => {
    const mcqs = extractMcqQuestions(SAMPLE_SECTIONS)
    const graded = gradeQuizSubmission(mcqs, [
      { questionId: 'q1', selectedOption: '4' },
      { questionId: 'q2', selectedOption: '45°' },
    ])
    expect(graded.score).toBe(2)
    expect(graded.totalMarks).toBe(4)
    expect(graded.percentage).toBe(50)
    expect(graded.correctCount).toBe(1)
    expect(graded.wrongCount).toBe(1)
    expect(graded.breakdown[0].isCorrect).toBe(true)
    expect(graded.breakdown[1].isCorrect).toBe(false)
    expect(graded.breakdown[1].correctAnswer).toBe('90°')
  })
})
