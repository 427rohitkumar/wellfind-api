import type { Payload } from 'payload'
import { extractRoles } from '@/lib/auth'

export const SIM_EMAIL_SUFFIX = '@wellfind.sim'
export const SIM_EMAIL_PREFIX = 'sim.'
export const SIM_DEFAULT_PASSWORD = 'SimUser@2026'
export const SIM_WIPE_CONFIRM = 'DELETE_SIM_DATA'

export type SimulationAreaInput = {
  name: string
  lat: number
  lng: number
  radiusKm?: number
  teachers: number
  students: number
  pairedCount: number
}

const TEACHER_NAMES = [
  'Amit Sharma', 'Priya Verma', 'Rahul Mishra', 'Neha Sinha', 'Vikash Kumar',
  'Anjali Gupta', 'Rohan Tiwari', 'Pooja Pandey', 'Sandeep Jha', 'Kiran Kumari',
]
const STUDENT_NAMES = [
  'Aarav Raj', 'Ananya Kumari', 'Vivaan Singh', 'Diya Verma', 'Kabir Sharma',
  'Meera Yadav', 'Rohan Gupta', 'Sneha Patel', 'Arjun Mishra', 'Kavya Jha',
  'Aditya Kumar', 'Ishita Roy', 'Nikhil Kumar', 'Tanya Singh', 'Harsh Verma',
]
const SUBJECTS = ['Mathematics', 'Science', 'English', 'Social Science', 'Physics', 'Hindi']
const BOARDS = ['CBSE', 'Bihar Board', 'ICSE']
const CLASSES = ['Class 5', 'Class 6', 'Class 7', 'Class 8', 'Class 9', 'Class 10']
const SLOTS = ['4:00 PM – 5:00 PM', '5:00 PM – 6:00 PM', '6:00 PM – 7:00 PM', '7:00 AM – 8:00 AM']
const SAMPLE_CHAPTERS = [
  'Number Systems & Basics',
  'Algebra & Linear Equations',
  'Force, Motion & Energy',
  'Atoms, Molecules & Matter',
]

export function isSuperAdmin(user: any): boolean {
  if (!user) return false
  const roles = extractRoles(user.roles, user.role)
  return roles.includes('super_admin')
}

function slugifyArea(name: string): string {
  return String(name || 'area')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 20) || 'area'
}

function isSimEmail(email?: string | null): boolean {
  const e = String(email || '').trim().toLowerCase()
  return e.startsWith(SIM_EMAIL_PREFIX) && e.endsWith(SIM_EMAIL_SUFFIX)
}

function jitterCoords(lat: number, lng: number, radiusKm: number, seed: number): { latitude: number; longitude: number } {
  const angle = (seed * 2.39996) % (2 * Math.PI) // golden angle for even spread
  const distKm = Math.max(0.15, Math.min(radiusKm, radiusKm * (0.25 + ((seed * 37) % 75) / 100)))
  const dLat = distKm / 111
  const dLng = distKm / (111 * Math.cos((lat * Math.PI) / 180))
  return {
    latitude: Number((lat + Math.sin(angle) * dLat).toFixed(6)),
    longitude: Number((lng + Math.cos(angle) * dLng).toFixed(6)),
  }
}

function fakePhone(seq: number): string {
  return `900000${String(1000 + (seq % 8999)).padStart(4, '0')}`
}

function gradeForPct(pct: number): string {
  if (pct >= 90) return 'A+'
  if (pct >= 80) return 'A'
  if (pct >= 70) return 'B+'
  if (pct >= 60) return 'B'
  if (pct >= 50) return 'C'
  return 'D'
}

function getMonthKey(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

function isoDateDaysAgo(daysAgo: number): string {
  const d = new Date(Date.now() - daysAgo * 86_400_000)
  return d.toISOString().slice(0, 10)
}

async function getAllSimUsers(payload: Payload): Promise<any[]> {
  const res = await (payload as any).find({
    collection: 'users',
    where: { email: { contains: SIM_EMAIL_SUFFIX } },
    limit: 2000,
    pagination: false,
    depth: 0,
    overrideAccess: true,
  })
  return (res.docs || []).filter((u: any) => isSimEmail(u.email))
}

export async function getSimulationStatus(payload: Payload) {
  const simUsers = await getAllSimUsers(payload)
  const simUserIds = simUsers.map((u) => Number(u.id)).filter(Boolean)

  if (simUserIds.length === 0) {
    return {
      totals: {
        users: 0,
        teachers: 0,
        students: 0,
        pairedSmartTuitions: 0,
        vacantMapDots: 0,
        sessions: 0,
        tests: 0,
        syllabusItems: 0,
        payments: 0,
      },
      byArea: [],
      credentials: [],
    }
  }

  const [teachersRes, enquiriesRes, demoRes, sessionsRes, testsRes, syllabusRes, paymentsRes] = await Promise.all([
    (payload as any).find({ collection: 'teacher-profiles', where: { user: { in: simUserIds } }, limit: 2000, depth: 0, overrideAccess: true }),
    (payload as any).find({ collection: 'student-enquiries', where: { parentUser: { in: simUserIds } }, limit: 2000, depth: 0, overrideAccess: true }),
    (payload as any).find({ collection: 'demo-requests', where: { parentUser: { in: simUserIds } }, limit: 2000, depth: 1, overrideAccess: true }),
    (payload as any).count({ collection: 'tuition-daily-sessions', where: { parentUser: { in: simUserIds } }, overrideAccess: true }),
    (payload as any).count({ collection: 'tuition-tests', where: { parentUser: { in: simUserIds } }, overrideAccess: true }),
    (payload as any).count({ collection: 'tuition-syllabus-items', where: { parentUser: { in: simUserIds } }, overrideAccess: true }),
    (payload as any).count({ collection: 'tuition-fee-payments', where: { parentUser: { in: simUserIds } }, overrideAccess: true }),
  ])

  const teachers = teachersRes.docs || []
  const enquiries = enquiriesRes.docs || []
  const demos = demoRes.docs || []
  const confirmedEnquiryIds = new Set(
    demos
      .filter((d: any) => d.bookingStatus === 'confirmed')
      .map((d: any) => (typeof d.requirement === 'object' ? Number(d.requirement?.id) : Number(d.requirement))),
  )

  const areaMap = new Map<string, { area: string; teachers: number; students: number; paired: number; vacant: number }>()
  const ensure = (name: string) => {
    const k = name || 'Unknown'
    if (!areaMap.has(k)) areaMap.set(k, { area: k, teachers: 0, students: 0, paired: 0, vacant: 0 })
    return areaMap.get(k)!
  }

  for (const t of teachers) ensure(t.locality).teachers += 1
  for (const e of enquiries) {
    const row = ensure(e.locality)
    row.students += 1
    if (confirmedEnquiryIds.has(Number(e.id))) row.paired += 1
    else row.vacant += 1
  }

  // Pick up to 3 active Smart Tracking pairs for easy two-sided app testing
  const userById = new Map(simUsers.map((u) => [Number(u.id), u]))
  const credentials = demos
    .filter((d: any) => d.bookingStatus === 'confirmed')
    .slice(0, 3)
    .map((d: any) => {
      const tUserId = typeof d.teacherUser === 'object' ? Number(d.teacherUser?.id) : Number(d.teacherUser)
      const pUserId = typeof d.parentUser === 'object' ? Number(d.parentUser?.id) : Number(d.parentUser)
      const req = typeof d.requirement === 'object' ? d.requirement : null
      const tUser = userById.get(tUserId)
      const pUser = userById.get(pUserId)
      return {
        area: req?.locality || 'Patna',
        studentClass: req?.studentClass || '',
        board: req?.board || '',
        teacherEmail: tUser?.email || '',
        teacherPhone: tUser?.phone || '',
        parentEmail: pUser?.email || '',
        parentPhone: pUser?.phone || '',
        password: SIM_DEFAULT_PASSWORD,
      }
    })

  return {
    totals: {
      users: simUsers.length,
      teachers: teachers.length,
      students: enquiries.length,
      pairedSmartTuitions: demos.filter((d: any) => d.bookingStatus === 'confirmed').length,
      vacantMapDots: Math.max(0, enquiries.length - confirmedEnquiryIds.size),
      sessions: Number(sessionsRes?.totalDocs ?? 0),
      tests: Number(testsRes?.totalDocs ?? 0),
      syllabusItems: Number(syllabusRes?.totalDocs ?? 0),
      payments: Number(paymentsRes?.totalDocs ?? 0),
    },
    byArea: [...areaMap.values()].sort((a, b) => a.area.localeCompare(b.area)),
    credentials,
  }
}

export async function seedSimulationAreas(payload: Payload, rawAreas: SimulationAreaInput[]) {
  const existingSimUsers = await getAllSimUsers(payload)
  let seq = existingSimUsers.length + 1
  const created = { areas: 0, teachers: 0, students: 0, paired: 0, vacant: 0, sessions: 0, tests: 0, syllabusItems: 0, payments: 0 }
  const monthKey = getMonthKey()
  const runStamp = Date.now().toString(36).slice(-4)

  for (const area of rawAreas) {
    const teacherCount = Math.max(0, Math.min(25, Math.round(Number(area.teachers) || 0)))
    const studentCount = Math.max(0, Math.min(40, Math.round(Number(area.students) || 0)))
    const pairedTarget = Math.max(0, Math.min(studentCount, teacherCount > 0 ? Math.round(Number(area.pairedCount) || 0) : 0))
    const radiusKm = Math.max(0.3, Math.min(10, Number(area.radiusKm) || 1.5))
    const slug = slugifyArea(area.name)
    created.areas += 1

    const teacherRecords: Array<{ userId: number; profileId: number; name: string; subject: string }> = []
    for (let i = 0; i < teacherCount; i += 1) {
      seq += 1
      const email = `sim.${slug}.t${i + 1}.${runStamp}${SIM_EMAIL_SUFFIX}`
      const phone = fakePhone(seq)
      const name = `[SIM] ${TEACHER_NAMES[(seq + i) % TEACHER_NAMES.length]}`
      const subject = SUBJECTS[(seq + i) % SUBJECTS.length]
      const coords = jitterCoords(area.lat, area.lng, radiusKm, seq)

      const userDoc = await (payload as any).create({
        collection: 'users',
        data: {
          email,
          password: SIM_DEFAULT_PASSWORD,
          role: 'teacher',
          roles: ['teacher'],
          fullName: name,
          phone,
          isActive: true,
        },
        overrideAccess: true,
      })

      const profileDoc = await (payload as any).create({
        collection: 'teacher-profiles',
        data: {
          user: userDoc.id,
          name,
          email,
          mobile: phone,
          gender: i % 2 === 0 ? 'male' : 'female',
          primarySubject: subject,
          qualification: i % 2 === 0 ? 'B.Sc (Hons), B.Ed' : 'M.Sc, Teaching Exp',
          experienceYears: 2 + (i % 6),
          classLevels: 'Class 5 to Class 10',
          boards: BOARDS[i % BOARDS.length],
          locality: area.name,
          latitude: coords.latitude,
          longitude: coords.longitude,
          serviceRadiusKm: 5,
          expectedMonthlyFee: String(3000 + (i % 4) * 500),
          teachingSchedule: 'mon_sat',
          approvalStatus: 'approved',
          isLiveOnMap: true,
          saasOptIn: true,
          saasAddonFee: 200,
          ratingAvg: 4.5 + (i % 5) * 0.1,
          reviewCount: 2 + (i % 5),
        },
        overrideAccess: true,
      })

      teacherRecords.push({ userId: Number(userDoc.id), profileId: Number(profileDoc.id), name, subject })
      created.teachers += 1
    }

    for (let i = 0; i < studentCount; i += 1) {
      seq += 1
      const email = `sim.${slug}.s${i + 1}.${runStamp}${SIM_EMAIL_SUFFIX}`
      const phone = fakePhone(seq)
      const name = `[SIM] ${STUDENT_NAMES[(seq + i) % STUDENT_NAMES.length]}`
      const studentClass = CLASSES[(seq + i) % CLASSES.length]
      const board = BOARDS[(seq + i) % BOARDS.length]
      const subject = SUBJECTS[(seq + i) % SUBJECTS.length]
      const coords = jitterCoords(area.lat, area.lng, radiusKm, seq + 13)
      const slot = SLOTS[(seq + i) % SLOTS.length]

      const parentUser = await (payload as any).create({
        collection: 'users',
        data: {
          email,
          password: SIM_DEFAULT_PASSWORD,
          role: 'student',
          roles: ['student'],
          fullName: name,
          phone,
          isActive: true,
        },
        overrideAccess: true,
      })

      const enquiryDoc = await (payload as any).create({
        collection: 'student-enquiries',
        data: {
          parentUser: parentUser.id,
          name,
          phoneNumber: phone,
          studentClass,
          board,
          subjects: [{ subject }],
          preferredTiming: slot,
          locality: area.name,
          latitude: coords.latitude,
          longitude: coords.longitude,
          budgetRange: '₹3,000 – ₹4,500 / month',
          agreedToPolicy: true,
          enquiryStatus: i < pairedTarget ? 'allocated' : 'new',
        },
        overrideAccess: true,
      })
      created.students += 1

      if (i < pairedTarget && teacherRecords.length > 0) {
        const teacher = teacherRecords[i % teacherRecords.length]
        const baseFee = 3200 + (i % 3) * 400
        const agreedFee = baseFee + 200
        const demoDoc = await (payload as any).create({
          collection: 'demo-requests',
          data: {
            parentUser: parentUser.id,
            requirement: enquiryDoc.id,
            teacher: teacher.profileId,
            teacherUser: teacher.userId,
            initiatedBy: 'parent',
            status: 'accepted',
            bookingStatus: 'confirmed',
            parentBookedAt: new Date(Date.now() - 12 * 86_400_000).toISOString(),
            confirmedAt: new Date(Date.now() - 10 * 86_400_000).toISOString(),
            classStartedAt: new Date(Date.now() - 9 * 86_400_000).toISOString(),
            agreedMonthlyFee: agreedFee,
            baseMonthlyFee: baseFee,
            parentFeeConfirmed: true,
            parentFeeConfirmedAt: new Date(Date.now() - 9 * 86_400_000).toISOString(),
            trackingMode: 'smart',
            teacherOffersSmartTracking: true,
            smartTrackingEnabled: true,
            smartTrackingFee: 200,
            smartTrackingStatus: 'active',
            smartTrackingActivatedAt: new Date(Date.now() - 9 * 86_400_000).toISOString(),
            leaderboardOptIn: i % 2 === 0,
            preferredSlot: slot,
          },
          overrideAccess: true,
        })
        created.paired += 1

        // 5 completed sessions (consecutive days for realistic streaks)
        for (let d = 0; d < 5; d += 1) {
          const dayKey = isoDateDaysAgo(d)
          await (payload as any).create({
            collection: 'tuition-daily-sessions',
            data: {
              demoRequest: demoDoc.id,
              teacherUser: teacher.userId,
              parentUser: parentUser.id,
              sessionDate: dayKey,
              status: 'completed',
              checkInAt: new Date(Date.now() - d * 86_400_000 - 3600_000).toISOString(),
              checkOutAt: new Date(Date.now() - d * 86_400_000).toISOString(),
              durationMinutes: 60,
              topicCovered: `${subject} — Practice & Chapter Revision (Day ${5 - d})`,
              focusLevel: d % 3 === 0 ? 'high' : 'medium',
            },
            overrideAccess: true,
          })
          created.sessions += 1
        }

        // 4 syllabus chapters
        for (let c = 0; c < SAMPLE_CHAPTERS.length; c += 1) {
          const done = c < 2
          await (payload as any).create({
            collection: 'tuition-syllabus-items',
            data: {
              demoRequest: demoDoc.id,
              teacherUser: teacher.userId,
              parentUser: parentUser.id,
              board,
              studentClass,
              subject,
              chapterTitle: SAMPLE_CHAPTERS[c],
              status: done ? 'completed' : c === 2 ? 'in_progress' : 'not_started',
              progressPercent: done ? 100 : c === 2 ? 40 : 0,
              position: c + 1,
              teacherChecked: done,
              studentChecked: c === 0,
            },
            overrideAccess: true,
          })
          created.syllabusItems += 1
        }

        // 2 tests with realistic percentages
        for (let tIdx = 0; tIdx < 2; tIdx += 1) {
          const maxMarks = 50
          const marksObtained = 28 + ((seq + i * 7 + tIdx * 9) % 21)
          const percentage = Math.round((marksObtained / maxMarks) * 100)
          await (payload as any).create({
            collection: 'tuition-tests',
            data: {
              demoRequest: demoDoc.id,
              teacherUser: teacher.userId,
              parentUser: parentUser.id,
              title: `${subject} Unit Test ${tIdx + 1}`,
              subject,
              chapterTitle: SAMPLE_CHAPTERS[tIdx],
              testType: tIdx === 0 ? 'chapter' : 'weekly',
              testDate: isoDateDaysAgo(tIdx === 0 ? 7 : 2),
              marksObtained,
              maxMarks,
              percentage,
              grade: gradeForPct(percentage),
              isWeakTopic: percentage < 60,
            },
            overrideAccess: true,
          })
          created.tests += 1
        }

        // Realistic test-mode fee ledger record (no live Razorpay charge)
        const payStatus: 'paid' | 'pending' | 'partial' =
          i % 3 === 0 ? 'paid' : i % 3 === 1 ? 'partial' : 'pending'
        const amountPaid = payStatus === 'paid' ? agreedFee : payStatus === 'partial' ? Math.round(agreedFee / 2) : 0
        await (payload as any).create({
          collection: 'tuition-fee-payments',
          data: {
            demoRequest: demoDoc.id,
            teacherUser: teacher.userId,
            parentUser: parentUser.id,
            monthKey,
            agreedMonthlyFee: agreedFee,
            amountDue: agreedFee,
            amountPaid,
            paymentMethod: i % 2 === 0 ? 'upi' : 'online',
            status: payStatus,
            markedByRole: 'teacher',
            parentConfirmed: payStatus === 'paid',
            teacherConfirmed: payStatus !== 'pending',
            receiptNumber: `SIM-${runStamp.toUpperCase()}-${seq}`,
            referenceNote: 'Simulation test-mode ledger record',
            ...(payStatus !== 'pending' ? { paidAt: new Date().toISOString() } : {}),
          },
          overrideAccess: true,
        })
        created.payments += 1
      } else {
        created.vacant += 1
      }
    }
  }

  return created
}

async function deleteByWhere(payload: Payload, collection: string, where: any): Promise<number> {
  const found = await (payload as any).find({
    collection,
    where,
    limit: 5000,
    pagination: false,
    depth: 0,
    overrideAccess: true,
  })
  const docs = found?.docs || []
  for (const d of docs) {
    await (payload as any).delete({
      collection,
      id: d.id,
      overrideAccess: true,
    })
  }
  return docs.length
}

export async function wipeSimulationData(payload: Payload, confirmText: string) {
  if (confirmText !== SIM_WIPE_CONFIRM) {
    throw new Error(`Type ${SIM_WIPE_CONFIRM} exactly to confirm deletion.`)
  }
  const simUsers = await getAllSimUsers(payload)
  const simUserIds = simUsers.map((u) => Number(u.id)).filter(Boolean)
  if (simUserIds.length === 0) {
    return { deleted: { users: 0, teachers: 0, students: 0, demoRequests: 0, sessions: 0, syllabusItems: 0, tests: 0, payments: 0 } }
  }

  const orUser = { or: [{ parentUser: { in: simUserIds } }, { teacherUser: { in: simUserIds } }] }
  // Delete in strict reverse dependency order so zero foreign keys break and zero real data is touched
  const payments = await deleteByWhere(payload, 'tuition-fee-payments', orUser)
  const tests = await deleteByWhere(payload, 'tuition-tests', orUser)
  const syllabusItems = await deleteByWhere(payload, 'tuition-syllabus-items', orUser)
  const sessions = await deleteByWhere(payload, 'tuition-daily-sessions', orUser)
  const demoRequests = await deleteByWhere(payload, 'demo-requests', orUser)
  const teachers = await deleteByWhere(payload, 'teacher-profiles', { user: { in: simUserIds } })
  const students = await deleteByWhere(payload, 'student-enquiries', { parentUser: { in: simUserIds } })

  for (const uid of simUserIds) {
    await (payload as any).delete({ collection: 'users', id: uid, overrideAccess: true })
  }

  return {
    deleted: {
      payments,
      tests,
      syllabusItems,
      sessions,
      demoRequests,
      teachers,
      students,
      users: simUserIds.length,
    },
  }
}
