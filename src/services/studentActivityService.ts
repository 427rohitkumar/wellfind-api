import type { Payload } from 'payload'
import { ServiceError } from '@/services/studentService'

export interface HeartbeatInput {
  sessionId?: number | string | null
  courseId?: number | string | null
  enrollmentId?: number | string | null
  lessonId?: string | null
  deltaSeconds?: number
}

const IST_TZ = 'Asia/Kolkata'
const SESSION_IDLE_GAP_MS = 15 * 60 * 1000
const ONLINE_NOW_MS = 3 * 60 * 1000

function getIstParts(date: Date) {
  const dateStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)

  const hourStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: IST_TZ,
    hour: '2-digit',
    hour12: false,
  }).format(date)

  const hour = Number.parseInt(hourStr, 10) % 24
  return { dateStr, hour: Number.isFinite(hour) ? hour : 0 }
}

function getIstWeekStartStr(now: Date): string {
  // Compute current Monday in IST
  const { dateStr } = getIstParts(now)
  const [y, m, d] = dateStr.split('-').map(Number)
  const utcMid = new Date(Date.UTC(y, m - 1, d))
  const day = utcMid.getUTCDay() // 0=Sun..6=Sat
  const diffToMon = (day + 6) % 7
  utcMid.setUTCDate(utcMid.getUTCDate() - diffToMon)
  return utcMid.toISOString().slice(0, 10)
}

function formatHourWindow(hour: number): string {
  const fmt = (h: number) => {
    const mod = ((h % 24) + 24) % 24
    const period = mod >= 12 ? 'PM' : 'AM'
    const h12 = mod % 12 === 0 ? 12 : mod % 12
    return `${h12}:00 ${period}`
  }
  return `${fmt(hour)} – ${fmt(hour + 1)} IST`
}

function toHours(seconds: number): number {
  return Math.round((seconds / 3600) * 100) / 100
}

function relId(val: unknown): number | null {
  if (typeof val === 'number') return val
  if (typeof val === 'string' && /^\d+$/.test(val)) return Number(val)
  if (val && typeof val === 'object' && 'id' in val) {
    const id = (val as { id?: unknown }).id
    return typeof id === 'number' ? id : typeof id === 'string' ? Number(id) : null
  }
  return null
}

/**
 * Records a learning session heartbeat for an authenticated student.
 * Extends the active session if within 15 minutes on the same IST day; otherwise starts a new session.
 */
export async function recordStudentHeartbeat(
  payload: Payload,
  user: { id: number | string },
  input: HeartbeatInput,
) {
  const now = new Date()
  const nowIso = now.toISOString()
  const { dateStr: todayIst, hour: hourIst } = getIstParts(now)
  const rawDelta = Number(input.deltaSeconds ?? 60)
  const delta = Number.isFinite(rawDelta) ? Math.max(0, Math.min(120, Math.round(rawDelta))) : 60

  const courseId = relId(input.courseId)
  const enrollmentId = relId(input.enrollmentId)
  const lessonId = input.lessonId ? String(input.lessonId).slice(0, 80) : undefined

  // Verify enrollment belongs to this student if provided
  let validEnrollmentId: number | null = null
  if (enrollmentId) {
    const enr = await (payload as any)
      .findByID({
        collection: 'course-enrollments',
        id: enrollmentId,
        depth: 0,
        overrideAccess: true,
        disableErrors: true,
      })
      .catch(() => null)
    if (enr && String(relId(enr.student)) === String(user.id)) {
      validEnrollmentId = Number(enr.id)
    }
  }

  let existing: Record<string, any> | null = null
  const requestedSessionId = relId(input.sessionId)
  if (requestedSessionId) {
    const found = await (payload as any)
      .findByID({
        collection: 'student-learning-sessions',
        id: requestedSessionId,
        depth: 0,
        overrideAccess: true,
        disableErrors: true,
      })
      .catch(() => null)
    if (
      found &&
      String(relId(found.student)) === String(user.id) &&
      found.sessionDate === todayIst &&
      now.getTime() - new Date(found.lastActiveAt).getTime() <= SESSION_IDLE_GAP_MS
    ) {
      existing = found
    }
  }

  if (!existing) {
    const cutoffIso = new Date(now.getTime() - SESSION_IDLE_GAP_MS).toISOString()
    const recent = await (payload as any).find({
      collection: 'student-learning-sessions',
      where: {
        and: [
          { student: { equals: user.id } },
          { sessionDate: { equals: todayIst } },
          { lastActiveAt: { greater_than_equal: cutoffIso } },
        ],
      },
      sort: '-lastActiveAt',
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    if (recent.docs?.length) {
      existing = recent.docs[0]
    }
  }

  let saved: Record<string, any>
  if (existing) {
    saved = await (payload as any).update({
      collection: 'student-learning-sessions',
      id: existing.id,
      data: {
        lastActiveAt: nowIso,
        durationSeconds: Number(existing.durationSeconds || 0) + delta,
        ...(courseId ? { course: courseId } : {}),
        ...(validEnrollmentId ? { enrollment: validEnrollmentId } : {}),
        ...(lessonId ? { lessonId } : {}),
      },
      overrideAccess: true,
    })
  } else {
    saved = await (payload as any).create({
      collection: 'student-learning-sessions',
      data: {
        student: user.id,
        ...(courseId ? { course: courseId } : {}),
        ...(validEnrollmentId ? { enrollment: validEnrollmentId } : {}),
        ...(lessonId ? { lessonId } : {}),
        sessionDate: todayIst,
        startedAt: nowIso,
        lastActiveAt: nowIso,
        durationSeconds: delta,
        startHourIst: hourIst,
      },
      overrideAccess: true,
    })
  }

  if (validEnrollmentId) {
    await (payload as any)
      .update({
        collection: 'course-enrollments',
        id: validEnrollmentId,
        data: {
          lastActivityAt: nowIso,
          ...(lessonId ? { lastLessonId: lessonId } : {}),
        },
        overrideAccess: true,
      })
      .catch(() => {})
  }

  return {
    sessionId: saved.id,
    sessionDate: saved.sessionDate,
    startedAt: saved.startedAt,
    lastActiveAt: saved.lastActiveAt,
    durationSeconds: Number(saved.durationSeconds || 0),
  }
}

/**
 * Aggregates session activity, daily/weekly/monthly/total durations, course-completion hours,
 * and peak active time-of-day for a student (by enrollmentId or studentId).
 */
export async function getStudentInsight(
  payload: Payload,
  params: { enrollmentId?: string | null; studentId?: string | null },
) {
  const enrollmentId = relId(params.enrollmentId)
  let studentId = relId(params.studentId)

  let primaryEnrollment: Record<string, any> | null = null
  if (enrollmentId) {
    primaryEnrollment = await (payload as any)
      .findByID({
        collection: 'course-enrollments',
        id: enrollmentId,
        depth: 1,
        overrideAccess: true,
        disableErrors: true,
      })
      .catch(() => null)
    if (!primaryEnrollment) {
      throw new ServiceError('Enrollment not found.', 404)
    }
    if (!studentId) {
      studentId = relId(primaryEnrollment.student)
    }
  }

  let enrollments: Record<string, any>[] = []
  if (studentId) {
    const enrRes = await (payload as any).find({
      collection: 'course-enrollments',
      where: { student: { equals: studentId } },
      limit: 50,
      depth: 1,
      sort: '-createdAt',
      overrideAccess: true,
    })
    enrollments = enrRes.docs || []
  } else if (primaryEnrollment) {
    enrollments = [primaryEnrollment]
  } else {
    throw new ServiceError('Provide enrollmentId or studentId.', 400)
  }

  let sessions: Record<string, any>[] = []
  if (studentId) {
    const sessRes = await (payload as any).find({
      collection: 'student-learning-sessions',
      where: { student: { equals: studentId } },
      limit: 1000,
      sort: '-startedAt',
      depth: 1,
      overrideAccess: true,
    })
    sessions = sessRes.docs || []
  } else if (enrollmentId) {
    const sessRes = await (payload as any).find({
      collection: 'student-learning-sessions',
      where: { enrollment: { equals: enrollmentId } },
      limit: 1000,
      sort: '-startedAt',
      depth: 1,
      overrideAccess: true,
    })
    sessions = sessRes.docs || []
  }

  const now = new Date()
  const { dateStr: todayIst } = getIstParts(now)
  const weekStartIst = getIstWeekStartStr(now)
  const monthPrefixIst = todayIst.slice(0, 7) // YYYY-MM

  let totalDurationSeconds = 0
  let weekDurationSeconds = 0
  let monthDurationSeconds = 0
  let todayDurationSeconds = 0
  let firstActiveTodayAt: string | null = null
  let lastActiveAt: string | null = null

  const hourBuckets = new Array<number>(24).fill(0)
  const dailyMap = new Map<
    string,
    { date: string; durationSeconds: number; sessionsCount: number; firstActiveAt: string | null }
  >()

  for (const s of sessions) {
    const dur = Math.max(0, Number(s.durationSeconds || 0))
    const sDate = String(s.sessionDate || getIstParts(new Date(s.startedAt)).dateStr)
    const startedAt = String(s.startedAt)
    const sLast = String(s.lastActiveAt || s.startedAt)

    totalDurationSeconds += dur
    if (sDate >= weekStartIst) weekDurationSeconds += dur
    if (sDate.startsWith(monthPrefixIst)) monthDurationSeconds += dur
    if (sDate === todayIst) {
      todayDurationSeconds += dur
      if (!firstActiveTodayAt || new Date(startedAt).getTime() < new Date(firstActiveTodayAt).getTime()) {
        firstActiveTodayAt = startedAt
      }
    }

    if (!lastActiveAt || new Date(sLast).getTime() > new Date(lastActiveAt).getTime()) {
      lastActiveAt = sLast
    }

    const hr =
      typeof s.startHourIst === 'number' && s.startHourIst >= 0 && s.startHourIst < 24
        ? s.startHourIst
        : getIstParts(new Date(startedAt)).hour
    hourBuckets[hr] += Math.max(dur, 60)

    const prev = dailyMap.get(sDate) || {
      date: sDate,
      durationSeconds: 0,
      sessionsCount: 0,
      firstActiveAt: null,
    }
    prev.durationSeconds += dur
    prev.sessionsCount += 1
    if (!prev.firstActiveAt || new Date(startedAt).getTime() < new Date(prev.firstActiveAt).getTime()) {
      prev.firstActiveAt = startedAt
    }
    dailyMap.set(sDate, prev)
  }

  // Fallback lastActiveAt from enrollment if no sessions recorded yet
  for (const enr of enrollments) {
    if (enr.lastActivityAt) {
      if (!lastActiveAt || new Date(enr.lastActivityAt).getTime() > new Date(lastActiveAt).getTime()) {
        lastActiveAt = String(enr.lastActivityAt)
      }
    }
  }

  // Most average active time (peak hour window in IST)
  let peakHour: number | null = null
  let peakWeight = 0
  for (let h = 0; h < 24; h += 1) {
    if (hourBuckets[h] > peakWeight) {
      peakWeight = hourBuckets[h]
      peakHour = h
    }
  }

  const activeDaysCount = dailyMap.size
  const averageDailyMinutes = activeDaysCount > 0 ? Math.round(totalDurationSeconds / 60 / activeDaysCount) : 0
  const averageSessionMinutes = sessions.length > 0 ? Math.round(totalDurationSeconds / 60 / sessions.length) : 0

  // Last 14 days daily breakdown (oldest -> newest for chart)
  const dailyBreakdown: Array<{
    date: string
    durationSeconds: number
    hours: number
    minutes: number
    sessionsCount: number
    firstActiveAt: string | null
  }> = []
  const [ty, tm, td] = todayIst.split('-').map(Number)
  for (let offset = 13; offset >= 0; offset -= 1) {
    const dt = new Date(Date.UTC(ty, tm - 1, td - offset))
    const key = dt.toISOString().slice(0, 10)
    const entry = dailyMap.get(key)
    const sec = entry?.durationSeconds || 0
    dailyBreakdown.push({
      date: key,
      durationSeconds: sec,
      hours: toHours(sec),
      minutes: Math.round(sec / 60),
      sessionsCount: entry?.sessionsCount || 0,
      firstActiveAt: entry?.firstActiveAt || null,
    })
  }

  // Course completion hours per enrollment
  const courseInsights = enrollments.map((enr) => {
    const cObj = typeof enr.course === 'object' && enr.course ? (enr.course as Record<string, any>) : null
    const cid = relId(enr.course)
    const enrId = Number(enr.id)
    const completedTime = enr.completedAt ? new Date(enr.completedAt).getTime() : null

    let totalCourseSec = 0
    let completionSec = 0
    for (const s of sessions) {
      const sEnrId = relId(s.enrollment)
      const sCourseId = relId(s.course)
      if ((sEnrId && sEnrId === enrId) || (!sEnrId && cid && sCourseId === cid)) {
        const dur = Math.max(0, Number(s.durationSeconds || 0))
        totalCourseSec += dur
        if (!completedTime || new Date(s.startedAt).getTime() <= completedTime) {
          completionSec += dur
        }
      }
    }

    const attempted = Number(enr.quizAttemptedCount || 0)
    const correct = Number(enr.quizCorrectCount || 0)

    return {
      enrollmentId: enrId,
      courseId: cid,
      courseTitle: cObj?.title || 'Skill Course',
      completionPercent: Number(enr.completionPercent || 0),
      completedLessonsCount: Number(enr.completedLessonsCount || 0),
      totalLessonsCount: Number(enr.totalLessonsCount || 0),
      quizAttemptedCount: attempted,
      quizCorrectCount: correct,
      quizAccuracyPercent: attempted > 0 ? Math.round((correct / attempted) * 100) : null,
      completedAt: enr.completedAt || null,
      totalCourseSeconds: totalCourseSec,
      totalCourseHours: toHours(totalCourseSec),
      hoursUntilCompletion: toHours(completionSec),
    }
  })

  const isOnlineNow = lastActiveAt ? now.getTime() - new Date(lastActiveAt).getTime() <= ONLINE_NOW_MS : false
  const targetEnr = primaryEnrollment || enrollments[0] || null

  return {
    student: {
      id: studentId,
      name: targetEnr?.studentName || 'Student',
      email: targetEnr?.studentEmail || '',
      phone: targetEnr?.studentPhone || '',
    },
    activity: {
      isActiveToday: firstActiveTodayAt !== null,
      isOnlineNow,
      firstActiveTodayAt,
      todayDurationSeconds,
      todayHours: toHours(todayDurationSeconds),
      lastActiveAt,
      totalDurationSeconds,
      totalHours: toHours(totalDurationSeconds),
      weekDurationSeconds,
      weekHours: toHours(weekDurationSeconds),
      monthDurationSeconds,
      monthHours: toHours(monthDurationSeconds),
      activeDaysCount,
      totalSessionsCount: sessions.length,
      averageDailyMinutes,
      averageSessionMinutes,
      mostAverageActiveTime: peakHour !== null ? formatHourWindow(peakHour) : null,
      peakHourIst: peakHour,
    },
    courseInsights,
    dailyBreakdown,
    recentSessions: sessions.slice(0, 25).map((s) => {
      const cObj = typeof s.course === 'object' && s.course ? (s.course as Record<string, any>) : null
      return {
        id: s.id,
        sessionDate: s.sessionDate,
        startedAt: s.startedAt,
        lastActiveAt: s.lastActiveAt,
        durationSeconds: Number(s.durationSeconds || 0),
        courseTitle: cObj?.title || 'Student Portal',
        lessonId: s.lessonId || null,
      }
    }),
  }
}
