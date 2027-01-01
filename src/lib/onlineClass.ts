export type TeachingMode = 'offline' | 'online' | 'both'
export type SessionMode = 'offline' | 'online'
export type MeetingProvider = 'google_meet' | 'zoom' | 'teams' | 'other'

export const TEACHING_MODES: readonly TeachingMode[] = ['offline', 'online', 'both']
export const SESSION_MODES: readonly SessionMode[] = ['offline', 'online']

export function normalizeTeachingMode(value: unknown): TeachingMode {
  if (value === 'online' || value === 'both' || value === 'offline') return value
  return 'offline'
}

export function normalizeSessionMode(value: unknown): SessionMode {
  if (value === 'online') return 'online'
  return 'offline'
}

/**
 * Validates that a meeting link is a syntactically valid HTTPS URL.
 * Rejects http://, javascript:, data:, relative paths, and empty strings.
 */
export function isValidHttpsMeetingUrl(raw: unknown): boolean {
  if (typeof raw !== 'string') return false
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length > 600) return false
  if (!/^https:\/\//i.test(trimmed)) return false
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'https:') return false
    if (!parsed.hostname || !parsed.hostname.includes('.')) return false
    return true
  } catch {
    return false
  }
}

export function normalizeMeetingUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  return isValidHttpsMeetingUrl(trimmed) ? trimmed : null
}

export function detectMeetingProvider(url?: string | null): MeetingProvider {
  const lower = String(url ?? '').toLowerCase()
  if (lower.includes('meet.google.com')) return 'google_meet'
  if (lower.includes('zoom.us') || lower.includes('zoom.com')) return 'zoom'
  if (lower.includes('teams.microsoft.com') || lower.includes('teams.live.com')) return 'teams'
  return 'other'
}

function tokenizeCsv(val: unknown): string[] {
  if (Array.isArray(val)) {
    return val
      .map(v => String(typeof v === 'string' ? v : (v as { subject?: string })?.subject ?? '').trim().toLowerCase())
      .filter(Boolean)
  }
  return String(val ?? '')
    .toLowerCase()
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)
}

/**
 * Pure, deterministic match score (0-100) for Online Radar concentric rings:
 *   - 90+   : inner ring
 *   - 70-89 : middle ring
 *   - <70   : outer ring
 */
export function computeOnlineMatchPercent(input: {
  teacherClasses?: unknown
  teacherSubjects?: unknown
  teacherBoards?: unknown
  studentClass?: unknown
  studentSubjects?: unknown
  studentBoard?: unknown
}): number {
  const tClasses = tokenizeCsv(input.teacherClasses)
  const tSubjects = tokenizeCsv(input.teacherSubjects)
  const tBoards = tokenizeCsv(input.teacherBoards)
  const sClass = String(input.studentClass ?? '').trim().toLowerCase()
  const sSubjects = tokenizeCsv(input.studentSubjects)
  const sBoard = String(input.studentBoard ?? '').trim().toLowerCase()

  let score = 0

  // Class match (40 pts)
  if (!sClass || tClasses.length === 0) {
    score += 25
  } else if (tClasses.some(c => c === sClass || c.includes('all'))) {
    score += 40
  } else {
    score += 10
  }

  // Subject overlap (40 pts)
  if (sSubjects.length === 0 || tSubjects.length === 0) {
    score += 25
  } else if (tSubjects.some(ts => ts.includes('all') || sSubjects.some(ss => ts.includes(ss) || ss.includes(ts)))) {
    const matched = sSubjects.filter(ss => tSubjects.some(ts => ts.includes('all') || ts.includes(ss) || ss.includes(ts))).length
    score += Math.round(25 + (matched / sSubjects.length) * 15)
  } else {
    score += 10
  }

  // Board match (20 pts)
  if (!sBoard || tBoards.length === 0) {
    score += 14
  } else if (tBoards.some(b => b === sBoard || b.includes('all'))) {
    score += 20
  } else {
    score += 8
  }

  return Math.max(0, Math.min(100, Math.round(score)))
}

