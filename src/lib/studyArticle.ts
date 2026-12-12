/**
 * The article parts of a study note besides its body: readable web address, "what you will learn" and
 * key point lists, practice questions and reading time. Pure functions, no database.
 */

export const STUDY_ACCESS = ['public', 'private'] as const
export type StudyAccess = (typeof STUDY_ACCESS)[number]

export const QUESTION_TYPES = ['mcq', 'short', 'long'] as const
export type QuestionType = (typeof QUESTION_TYPES)[number]

export interface NoteQuestion {
  type: QuestionType
  text: string
  options: string[]
  answer: string
  hint: string
}

export interface AudioSyncCue {
  start: number
  end: number
  text: string
}

export interface NoteSection {
  id: string
  title: string
  body: string
  hinglishBody?: string
  summaryBody?: string
  audioUrl?: string
  audioSrtName?: string
  audioSync?: AudioSyncCue[]
  playerUrl?: string
  playerName?: string
}

export const MAX_SECTIONS = 40
export const MAX_AUDIO_CUES = 2000
export const MAX_QUESTIONS = 60
export const MAX_POINTS = 12

export const slugify = (value: unknown): string =>
  String(value ?? '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/, '')

/** `chapter-3-light-and-shadows`; other types add their name, for example `-worksheet`. */
export function chapterSlug(doc: { chapterNumber?: unknown; chapterTitle?: unknown; contentType?: unknown }): string {
  const name = slugify(doc.chapterTitle)
  const number = Number(doc.chapterNumber)
  const base = Number.isInteger(number) && number > 0 ? `chapter-${number}${name ? `-${name}` : ''}` : name
  const type = doc.contentType && doc.contentType !== 'Chapter Notes' ? slugify(doc.contentType) : ''
  return slugify([base || 'note', type].filter(Boolean).join('-')) || 'note'
}

/** Text typed in the CRM: line breaks kept, control characters and runs of blank lines removed. */
export const plainText = (value: unknown, max: number): string =>
  String(value ?? '')
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max)

export class ArticleInputError extends Error {
  constructor(
    readonly field: string,
    message: string,
  ) {
    super(message)
  }
}

/** A list of short lines (one per row in the CRM): an array, or text with one item on each line. */
export function listInput(raw: unknown, field: string, maxLength: number): string[] {
  const rows = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split('\n') : null
  if (!rows) throw new ArticleInputError(field, 'This must be a list.')
  const items = rows.map((r) => plainText(r, maxLength).replace(/\s+/g, ' ')).filter(Boolean)
  if (items.length > MAX_POINTS) throw new ArticleInputError(field, `Add at most ${MAX_POINTS} points.`)
  return items
}

/** Stored lists, read leniently. */
export const readList = (value: unknown): string[] => (Array.isArray(value) ? value.map((v) => String(v ?? '').trim()).filter(Boolean) : [])

export function questionInput(raw: unknown): NoteQuestion[] {
  if (!Array.isArray(raw)) throw new ArticleInputError('questions', 'Questions must be a list.')
  const rows = raw.filter((q) => q && typeof q === 'object' && (plainText(q.text, 10) || (Array.isArray(q.options) && q.options.length)))
  if (rows.length > MAX_QUESTIONS) throw new ArticleInputError('questions', `Add at most ${MAX_QUESTIONS} questions to one note.`)
  return rows.map((q, i) => {
    const type = q.type as QuestionType
    if (!(QUESTION_TYPES as readonly string[]).includes(type)) throw new ArticleInputError('questions', `Question ${i + 1}: choose multiple choice, short answer or long answer.`)
    const text = plainText(q.text, 1500)
    if (!text) throw new ArticleInputError('questions', `Question ${i + 1}: write the question.`)
    let options: string[] = []
    if (type === 'mcq') {
      options = (Array.isArray(q.options) ? q.options : []).map((o: unknown) => plainText(o, 300).replace(/\s+/g, ' ')).filter(Boolean)
      if (options.length < 2 || options.length > 6) throw new ArticleInputError('questions', `Question ${i + 1}: a multiple choice question needs 2 to 6 options.`)
    }
    return { type, text, options, answer: plainText(q.answer, 1500), hint: plainText(q.hint, 600) }
  })
}

/** Stored questions, read leniently. */
export function readQuestions(value: unknown): NoteQuestion[] {
  return (Array.isArray(value) ? value : [])
    .filter((q) => q && typeof q === 'object' && (QUESTION_TYPES as readonly string[]).includes(q.type) && String(q.text ?? '').trim())
    .map((q) => ({
      type: q.type as QuestionType,
      text: String(q.text),
      options: q.type === 'mcq' && Array.isArray(q.options) ? q.options.map((o: unknown) => String(o ?? '')).filter(Boolean) : [],
      answer: String(q.answer ?? ''),
      hint: String(q.hint ?? ''),
    }))
}

function readAudioSync(raw: unknown): AudioSyncCue[] {
  if (!Array.isArray(raw)) return []
  return raw
    .slice(0, MAX_AUDIO_CUES)
    .filter((c) => c && typeof c === 'object')
    .map((c) => {
      const cue = c as Partial<AudioSyncCue>
      const start = Math.max(0, Number(cue.start) || 0)
      const end = Math.max(start, Number(cue.end) || start)
      const text = plainText(cue.text, 1000)
      return { start: Math.round(start * 1000) / 1000, end: Math.round(end * 1000) / 1000, text }
    })
    .filter((c) => c.text.length > 0)
}

function cleanAudioUrl(raw: unknown): string {
  const url = String(raw ?? '').trim().slice(0, 1000)
  if (!url) return ''
  return /^https?:\/\/[^\s]+$/i.test(url) || /^\/api\/media\/file\/[^\s?#]+$/.test(url) ? url : ''
}

export function sectionInput(raw: unknown, cleanHtml: (v: unknown) => string): NoteSection[] {
  if (!Array.isArray(raw)) throw new ArticleInputError('sections', 'Sections must be a list.')
  const rows = raw.filter(
    (s) =>
      s &&
      typeof s === 'object' &&
      (plainText((s as NoteSection).title, 200) ||
        cleanHtml((s as NoteSection).body) ||
        cleanHtml((s as NoteSection).hinglishBody) ||
        cleanHtml((s as NoteSection).summaryBody)),
  )
  if (rows.length > MAX_SECTIONS) throw new ArticleInputError('sections', `Add at most ${MAX_SECTIONS} sections to one module.`)
  return rows.map((s, i) => {
    const item = s as Partial<NoteSection>
    const title = plainText(item.title, 200) || `Section ${i + 1}`
    const body = cleanHtml(item.body)
    const hinglishBody = cleanHtml(item.hinglishBody)
    const summaryBody = cleanHtml(item.summaryBody)
    const audioUrl = cleanAudioUrl(item.audioUrl)
    const audioSrtName = plainText(item.audioSrtName, 160)
    const audioSync = readAudioSync(item.audioSync)
    const playerUrl = cleanAudioUrl(item.playerUrl)
    const playerName = plainText(item.playerName, 160)
    const id = plainText(item.id, 60) || `sec-${i + 1}`
    return { id, title, body, hinglishBody, summaryBody, audioUrl, audioSrtName, audioSync, playerUrl, playerName }
  })
}

export function readSections(value: unknown): NoteSection[] {
  return (Array.isArray(value) ? value : [])
    .filter(
      (s) =>
        s &&
        typeof s === 'object' &&
        (String((s as NoteSection).title ?? '').trim() ||
          String((s as NoteSection).body ?? '').trim() ||
          String((s as NoteSection).hinglishBody ?? '').trim() ||
          String((s as NoteSection).summaryBody ?? '').trim() ||
          String((s as NoteSection).playerUrl ?? '').trim()),
    )
    .map((s, i) => ({
      id: String((s as NoteSection).id || `sec-${i + 1}`),
      title: String((s as NoteSection).title || `Section ${i + 1}`),
      body: String((s as NoteSection).body || ''),
      hinglishBody: String((s as NoteSection).hinglishBody || ''),
      summaryBody: String((s as NoteSection).summaryBody || ''),
      audioUrl: cleanAudioUrl((s as NoteSection).audioUrl),
      audioSrtName: String((s as NoteSection).audioSrtName || ''),
      audioSync: readAudioSync((s as NoteSection).audioSync),
      playerUrl: cleanAudioUrl((s as NoteSection).playerUrl),
      playerName: String((s as NoteSection).playerName || ''),
    }))
}

/** Minutes to read the article at about 200 words a minute, at least one. */
export function readingMinutes(parts: { body?: unknown; intro?: unknown; learnPoints?: string[]; keyPoints?: string[]; questions?: NoteQuestion[] }): number {
  const text = [
    String(parts.body ?? '').replace(/<[^>]*>/g, ' '),
    String(parts.intro ?? ''),
    ...(parts.learnPoints ?? []),
    ...(parts.keyPoints ?? []),
    ...(parts.questions ?? []).flatMap((q) => [q.text, ...q.options]),
  ].join(' ')
  const words = text.split(/\s+/).filter(Boolean).length
  return Math.max(1, Math.ceil(words / 200))
}

/** A picture on Cloudinary (or the API's own media folder in development). */
export const isSharedImage = (url: string) => /^https:\/\/[^\s]+$/i.test(url) || /^\/api\/media\/file\/[^\s?#]+$/.test(url)
