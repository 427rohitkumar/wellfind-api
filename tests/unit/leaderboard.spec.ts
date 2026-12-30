import { describe, expect, it } from 'vitest'
import {
  buildRankedLeaderboard,
  computeStreakDays,
  haversineKm,
  isSameNormalizedText,
  toInitials,
} from '@/lib/leaderboard'

describe('Area Leaderboard helpers (privacy & fairness)', () => {
  it('converts full names strictly to anonymized initials', () => {
    expect(toInitials('Rahul Kumar')).toBe('R.K.')
    expect(toInitials('Shubham Raj Verma')).toBe('S.V.')
    expect(toInitials('Priya')).toBe('P.')
    expect(toInitials('   ')).toBe('S.')
    expect(toInitials(null)).toBe('S.')
  })

  it('computes consecutive completed study day streaks accurately', () => {
    expect(computeStreakDays(['2026-12-29', '2026-12-30', '2026-12-31'], '2026-12-31')).toBe(3)
    // Duplicate sessions on same day still count once
    expect(computeStreakDays(['2026-12-30', '2026-12-30', '2026-12-31'], '2026-12-31')).toBe(2)
    // Streak stays alive if last session was yesterday
    expect(computeStreakDays(['2026-12-28', '2026-12-29', '2026-12-30'], '2026-12-31')).toBe(3)
    // Broken streak resets to 0
    expect(computeStreakDays(['2026-12-25', '2026-12-26'], '2026-12-31')).toBe(0)
  })

  it('ranks peers with tie handling, caps top 10, and exposes zero PII fields', () => {
    const candidates = Array.from({ length: 12 }, (_, idx) => ({
      demoRequestId: idx + 1,
      initials: toInitials(`Student ${String.fromCharCode(65 + idx)} Test`),
      value: 70 + idx * 2,
      isCurrentStudent: idx === 0,
    }))
    // Add tie with rank #1
    candidates.push({
      demoRequestId: 99,
      initials: 'A.B.',
      value: candidates[11].value,
      isCurrentStudent: false,
    })

    const result = buildRankedLeaderboard(
      candidates,
      { initials: 'S.T.', value: 70, optedIn: true },
      10,
    )

    expect(result.totalParticipants).toBe(13)
    expect(result.entries).toHaveLength(10)
    expect(result.entries[0].rank).toBe(1)
    expect(result.entries[1].rank).toBe(1) // tie shares rank 1
    expect(result.myEntry.rank).toBe(13) // still returned even outside top 10
    expect(result.myEntry.isCurrentStudent).toBe(true)

    // Ensure no unexpected PII keys ever exist
    const allowedKeys = new Set(['rank', 'initials', 'value', 'isCurrentStudent'])
    for (const entry of [...result.entries, result.myEntry]) {
      expect(Object.keys(entry).every((k) => allowedKeys.has(k))).toBe(true)
    }
  })

  it('hides rank when student is opted out', () => {
    const result = buildRankedLeaderboard(
      [{ demoRequestId: 2, initials: 'A.K.', value: 88, isCurrentStudent: false }],
      { initials: 'R.S.', value: 91, optedIn: false },
    )
    expect(result.myEntry.rank).toBeNull()
    expect(result.entries.every((e) => !e.isCurrentStudent)).toBe(true)
  })

  it('matches normalized board/class strings and nearby distance', () => {
    expect(isSameNormalizedText('CBSE', ' cbse ')).toBe(true)
    expect(isSameNormalizedText('Class 8', 'class   8')).toBe(true)
    expect(isSameNormalizedText('CBSE', 'ICSE')).toBe(false)
    // Patna Kankarbagh -> Boring Road (~5km)
    expect(haversineKm(25.5941, 85.1376, 25.6127, 85.1157)).toBeLessThan(10)
  })
})
