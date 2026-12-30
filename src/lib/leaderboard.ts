/**
 * Pure, privacy-safe helpers for the opt-in Area Leaderboard.
 * Never returns full names, phone numbers, addresses, or coordinates.
 */

export type LeaderboardEntry = {
  rank: number
  initials: string
  value: number
  isCurrentStudent: boolean
}

export type LeaderboardCandidate = {
  demoRequestId: number
  initials: string
  value: number
  isCurrentStudent: boolean
}

export function toInitials(rawName?: string | null): string {
  const parts = String(rawName || '')
    .trim()
    .split(/\s+/)
    .map((p) => p.replace(/[^A-Za-z]/g, ''))
    .filter(Boolean)

  if (parts.length === 0) return 'S.'
  if (parts.length === 1) return `${parts[0][0].toUpperCase()}.`
  return `${parts[0][0].toUpperCase()}.${parts[parts.length - 1][0].toUpperCase()}.`
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const R = 6371
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number)
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays))
  return dt.toISOString().slice(0, 10)
}

/**
 * Counts consecutive completed study days ending on todayKey or yesterday.
 */
export function computeStreakDays(sessionDates: string[], todayKey: string): number {
  const unique = new Set(sessionDates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))
  if (unique.size === 0) return 0

  let cursor = todayKey
  if (!unique.has(cursor)) {
    cursor = shiftDateKey(todayKey, -1)
    if (!unique.has(cursor)) return 0
  }

  let streak = 0
  while (unique.has(cursor)) {
    streak += 1
    cursor = shiftDateKey(cursor, -1)
  }
  return streak
}

/**
 * Ranks opted-in peers descending by value, ties share the same rank,
 * and returns top 10 anonymized entries + current student's entry.
 */
export function buildRankedLeaderboard(
  candidates: LeaderboardCandidate[],
  currentEntry: { initials: string; value: number; optedIn: boolean },
  limit = 10,
): {
  entries: LeaderboardEntry[]
  myEntry: { rank: number | null; initials: string; value: number; isCurrentStudent: true }
  totalParticipants: number
} {
  const sorted = [...candidates].sort((a, b) => {
    if (b.value !== a.value) return b.value - a.value
    if (a.isCurrentStudent !== b.isCurrentStudent) return a.isCurrentStudent ? -1 : 1
    return a.demoRequestId - b.demoRequestId
  })

  let prevValue: number | null = null
  let prevRank = 0
  const ranked: LeaderboardEntry[] = sorted.map((c, idx) => {
    const rank = prevValue !== null && c.value === prevValue ? prevRank : idx + 1
    prevValue = c.value
    prevRank = rank
    return {
      rank,
      initials: c.initials,
      value: Math.round(c.value),
      isCurrentStudent: c.isCurrentStudent,
    }
  })

  const mine = currentEntry.optedIn
    ? ranked.find((e) => e.isCurrentStudent) ?? null
    : null

  return {
    entries: ranked.slice(0, limit),
    myEntry: {
      rank: mine ? mine.rank : null,
      initials: currentEntry.initials,
      value: Math.round(currentEntry.value),
      isCurrentStudent: true,
    },
    totalParticipants: ranked.length,
  }
}

export function isSameNormalizedText(a?: string | null, b?: string | null): boolean {
  const na = String(a || '').trim().toLowerCase().replace(/\s+/g, ' ')
  const nb = String(b || '').trim().toLowerCase().replace(/\s+/g, ' ')
  return Boolean(na && nb && na === nb)
}
