/**
 * The time window of an online assessment test: it opens at `scheduledAt` and closes after the
 * paper's duration. The server decides; the website only displays what is computed here.
 */

/** Extra time after the end in which a submission is still accepted (network delay, auto-submit). */
export const SUBMIT_GRACE_MS = 2 * 60 * 1000

export type OnlineWindowState = 'not_started' | 'open' | 'expired'

export function onlineWindow(scheduledAt: unknown, durationMinutes: unknown, now = Date.now()) {
  const duration = Number(durationMinutes) > 0 ? Number(durationMinutes) : 45
  const start = typeof scheduledAt === 'string' || scheduledAt instanceof Date ? new Date(scheduledAt).getTime() : NaN
  if (Number.isNaN(start)) return null
  const end = start + duration * 60 * 1000
  const state: OnlineWindowState = now < start ? 'not_started' : now < end ? 'open' : 'expired'
  return {
    state,
    startsAt: new Date(start).toISOString(),
    endsAt: new Date(end).toISOString(),
    serverNow: new Date(now).toISOString(),
    durationMinutes: duration,
  }
}

/* A 4-digit PIN can be guessed, so wrong attempts are limited per link (per server process). */
const MAX_FAILURES = 5
const LOCK_MS = 15 * 60 * 1000
const failures = new Map<string, { count: number; until: number }>()

export function isLinkLocked(token: string, now = Date.now()): boolean {
  const entry = failures.get(token)
  if (!entry) return false
  if (entry.until <= now) {
    failures.delete(token)
    return false
  }
  return entry.count >= MAX_FAILURES
}

export function recordLinkFailure(token: string, now = Date.now()) {
  const entry = failures.get(token)
  failures.set(token, { count: (entry && entry.until > now ? entry.count : 0) + 1, until: now + LOCK_MS })
}

export const clearLinkFailures = (token: string) => failures.delete(token)
