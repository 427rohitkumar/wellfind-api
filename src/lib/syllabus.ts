/**
 * Pure helpers for the academic paper library: boards, subject matching and duplicate detection.
 * Student class and subject are free text, so they are normalized before comparing.
 */
import { parseClassRange } from '@/lib/teacherMatching'
import { paperQuestions } from '@/lib/onlineGrading'

export const BOARDS = ['CBSE', 'ICSE', 'Bihar Board'] as const
export type Board = (typeof BOARDS)[number]

export const isBoard = (v: unknown): v is Board => (BOARDS as readonly string[]).includes(String(v))

const norm = (v: unknown) => String(v ?? '').toLowerCase().replace(/\s+/g, ' ').trim()

/** One key per school subject, so "Maths" and "Mathematics" or "SST" and "Social Science" meet. */
export function subjectKey(raw: unknown): string {
  const text = norm(raw).replace(/\(.*?\)/g, '').trim()
  if (!text) return ''
  if (/all (school )?subjects/.test(text)) return 'all'
  if (/social|\bsst\b/.test(text)) return 'social science'
  if (/math/.test(text)) return 'mathematics'
  if (/computer|coding/.test(text)) return 'computer'
  if (/english/.test(text)) return 'english'
  if (/hindi/.test(text)) return 'hindi'
  if (/sanskrit/.test(text)) return 'sanskrit'
  if (/\bevs\b|environment/.test(text)) return 'evs'
  for (const branch of ['physics', 'chemistry', 'biology']) if (text.includes(branch)) return branch
  if (/science/.test(text)) return 'science'
  return text
}

const SCIENCE_BRANCHES = ['physics', 'chemistry', 'biology']

/** Does a student taking `studentSubject` need papers of `paperSubject`? */
export function subjectCovers(studentSubject: unknown, paperSubject: unknown): boolean {
  const student = subjectKey(studentSubject)
  const paper = subjectKey(paperSubject)
  if (!student || !paper) return false
  if (student === 'all' || student === paper) return true
  return student === 'science' && SCIENCE_BRANCHES.includes(paper)
}

export function sameClass(a: unknown, b: unknown): boolean {
  const x = parseClassRange(a)
  const y = parseClassRange(b)
  if (!x || !y || x === 'all' || y === 'all') return norm(a) !== '' && norm(a) === norm(b)
  return x.min === y.min && x.max === y.max
}

export interface StudentPlace {
  studentClass: string
  subject: string
  board: string
}

/** An unknown board (on the paper or the student) does not hide anything. */
export function paperFits(paper: { studentClass?: unknown; subject?: unknown; board?: unknown }, student: StudentPlace): boolean {
  if (!sameClass(paper.studentClass, student.studentClass)) return false
  if (!subjectCovers(student.subject, paper.subject)) return false
  return !paper.board || !student.board || paper.board === student.board
}

const plain = (v: unknown) =>
  String(v ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}+\-*/=<>^%.]+/gu, ' ')
    .replace(/[.]+(\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/** One text per question (prompt and options in any order), used to spot repeated papers. */
export function questionFingerprints(sections: unknown): Set<string> {
  return new Set(
    paperQuestions(sections)
      .map((q) => [plain(q.question.prompt), ...((q.question.options ?? []) as unknown[]).map(plain).sort()].join('|'))
      .filter((f) => f.replace(/\|/g, '')),
  )
}

/** How much of paper `a` is already in paper `b`. `exact`: both hold the same questions. */
export function overlap(a: Set<string>, b: Set<string>): { percent: number; exact: boolean } {
  if (!a.size || !b.size) return { percent: 0, exact: false }
  const common = [...a].filter((f) => b.has(f)).length
  return { percent: Math.round((common / a.size) * 100), exact: common === a.size && a.size === b.size }
}
