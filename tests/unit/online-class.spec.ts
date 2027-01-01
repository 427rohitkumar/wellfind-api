import { describe, expect, it } from 'vitest'
import {
  computeOnlineMatchPercent,
  detectMeetingProvider,
  isValidHttpsMeetingUrl,
  normalizeMeetingUrl,
  normalizeSessionMode,
  normalizeTeachingMode,
} from '@/lib/onlineClass'

describe('onlineClass helpers', () => {
  it('defaults unknown teachingMode to offline', () => {
    expect(normalizeTeachingMode(undefined)).toBe('offline')
    expect(normalizeTeachingMode('hybrid')).toBe('offline')
    expect(normalizeTeachingMode('offline')).toBe('offline')
    expect(normalizeTeachingMode('online')).toBe('online')
    expect(normalizeTeachingMode('both')).toBe('both')
  })

  it('defaults unknown sessionMode to offline', () => {
    expect(normalizeSessionMode(undefined)).toBe('offline')
    expect(normalizeSessionMode('both')).toBe('offline')
    expect(normalizeSessionMode('online')).toBe('online')
  })

  it('accepts valid https meeting URLs and rejects insecure or malformed ones', () => {
    expect(isValidHttpsMeetingUrl('https://meet.google.com/abc-defg-hij')).toBe(true)
    expect(isValidHttpsMeetingUrl('https://us05web.zoom.us/j/1234567890?pwd=abc')).toBe(true)
    expect(isValidHttpsMeetingUrl('https://teams.microsoft.com/l/meetup-join/123')).toBe(true)

    expect(isValidHttpsMeetingUrl('http://meet.google.com/abc-defg-hij')).toBe(false)
    expect(isValidHttpsMeetingUrl('javascript:alert(1)')).toBe(false)
    expect(isValidHttpsMeetingUrl('not a url')).toBe(false)
    expect(isValidHttpsMeetingUrl('https://localhost/meet')).toBe(false)
    expect(isValidHttpsMeetingUrl('')).toBe(false)
    expect(isValidHttpsMeetingUrl(null)).toBe(false)
  })

  it('normalizes valid meeting URLs and returns null for invalid ones', () => {
    expect(normalizeMeetingUrl('  https://meet.google.com/xyz-abcd-efg  ')).toBe(
      'https://meet.google.com/xyz-abcd-efg',
    )
    expect(normalizeMeetingUrl('http://zoom.us/j/1')).toBeNull()
    expect(normalizeMeetingUrl('   ')).toBeNull()
  })

  it('detects Google Meet, Zoom, Teams, and generic providers', () => {
    expect(detectMeetingProvider('https://meet.google.com/abc-defg-hij')).toBe('google_meet')
    expect(detectMeetingProvider('https://us04web.zoom.us/j/998877')).toBe('zoom')
    expect(detectMeetingProvider('https://teams.microsoft.com/l/meetup-join/1')).toBe('teams')
    expect(detectMeetingProvider('https://example.com/room')).toBe('other')
  })

  it('scores Online Radar match percentages into 90+, 70-89, and outer bands', () => {
    const exact = computeOnlineMatchPercent({
      teacherClasses: 'Class 8, Class 9, Class 10',
      teacherSubjects: 'Maths, Science',
      teacherBoards: 'CBSE',
      studentClass: 'Class 10',
      studentSubjects: ['Maths', 'Science'],
      studentBoard: 'CBSE',
    })
    expect(exact).toBe(100)

    const partial = computeOnlineMatchPercent({
      teacherClasses: 'Class 8, Class 10',
      teacherSubjects: 'Maths, English',
      teacherBoards: 'ICSE',
      studentClass: 'Class 10',
      studentSubjects: ['Maths', 'Science'],
      studentBoard: 'CBSE',
    })
    expect(partial).toBeGreaterThanOrEqual(70)
    expect(partial).toBeLessThan(90)

    const low = computeOnlineMatchPercent({
      teacherClasses: 'Class 1',
      teacherSubjects: 'Hindi',
      teacherBoards: 'Bihar Board',
      studentClass: 'Class 10',
      studentSubjects: ['Physics'],
      studentBoard: 'ICSE',
    })
    expect(low).toBeLessThan(70)
  })
})
