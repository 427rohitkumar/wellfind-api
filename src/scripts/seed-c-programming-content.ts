/**
 * Idempotent seed script to feed the workspace `index.html` (14 C Programming modules)
 * into Content Manager (`study-courses` + `study-materials`) and link it to the
 * Skill Course "C Programming & Logic Building: From Scratch to Systems".
 *
 * Usage (from wellfind-api):
 *   npx tsx src/scripts/seed-c-programming-content.ts
 */
import fs from 'node:fs'
import path from 'node:path'
import { getPayload } from 'payload'
import config from '@/payload.config'
import { C_MODULE_QUESTIONS } from './cProgrammingQuestions'

interface HtmlSection {
  id: string
  title: string
  tag?: string
  html: string
}

interface HtmlModule {
  id: string
  num: string
  title: string
  subtitle?: string
  slides?: string
  sections: HtmlSection[]
}

const COURSE_NAME = 'C Programming and Logic Building from Scratch to Systems'
const COURSE_CATEGORY = 'Coding'

function extractModulesFromIndexHtml(): HtmlModule[] {
  const candidates = [
    path.resolve(process.cwd(), '../index.html'),
    path.resolve(process.cwd(), 'index.html'),
  ]
  const filePath = candidates.find((p) => fs.existsSync(p))
  if (!filePath) {
    throw new Error('Could not find index.html in workspace root.')
  }
  const html = fs.readFileSync(filePath, 'utf8')
  const match = html.match(/const MODULES = (\[[\s\S]*?\]);\s*\n/)
  if (!match) {
    throw new Error('Could not locate const MODULES = [...] inside index.html.')
  }
  return JSON.parse(match[1]) as HtmlModule[]
}

function buildModuleHtml(mod: HtmlModule): string {
  const parts: string[] = []
  if (mod.subtitle) {
    parts.push(`<p><em>${mod.subtitle}</em></p>`)
  }
  for (const sec of mod.sections) {
    const tag = sec.tag ? ` <small>(${sec.tag})</small>` : ''
    parts.push(`<section><h3>${sec.title}${tag}</h3>${sec.html}</section>`)
  }
  return parts.join('\n')
}

async function main() {
  const modules = extractModulesFromIndexHtml()
  const payload = await getPayload({ config })
  const api = payload as any

  // 1. Upsert Content Manager StudyCourse collection
  const existingSc = await api.find({
    collection: 'study-courses',
    where: { courseName: { equals: COURSE_NAME } },
    limit: 1,
    overrideAccess: true,
  })
  const scData = {
    courseCategory: COURSE_CATEGORY,
    courseName: COURSE_NAME,
    description:
      'Complete 14-module C Programming & Logic Building documentation from index.html: fundamentals, variables, loops, arrays, strings, pointers, functions, recursion, structures, and enums.',
    thumbnail: 'https://images.unsplash.com/photo-1555066931-4365d14bab8c?auto=format&fit=crop&w=800&q=80',
  }
  if (existingSc.docs[0]) {
    await api.update({ collection: 'study-courses', id: existingSc.docs[0].id, data: scData, overrideAccess: true })
  } else {
    await api.create({ collection: 'study-courses', data: scData, overrideAccess: true })
  }

  // 2. Upsert each module as a published StudyMaterial lesson in this course
  for (let i = 0; i < modules.length; i += 1) {
    const mod = modules[i]
    const chapterNumber = i + 1
    const title = `Module ${mod.num}: ${mod.title}`
    const body = buildModuleHtml(mod)
    const summary = `${mod.sections.length} topics (${mod.slides || 'Notes & Code Examples'})`

    const existingLesson = await api.find({
      collection: 'study-materials',
      where: {
        and: [
          { track: { equals: 'course' } },
          { courseName: { equals: COURSE_NAME } },
          { chapterNumber: { equals: chapterNumber } },
        ],
      },
      limit: 1,
      overrideAccess: true,
    })

    const lessonData = {
      title,
      track: 'course',
      courseCategory: COURSE_CATEGORY,
      courseName: COURSE_NAME,
      chapterNumber,
      chapterTitle: mod.title,
      contentType: 'Chapter Notes',
      summary,
      intro: mod.subtitle || summary,
      body,
      questions: C_MODULE_QUESTIONS[chapterNumber] || [],
      access: 'private',
      status: 'published',
      readingMinutes: Math.max(5, mod.sections.length * 3),
    }

    if (existingLesson.docs[0]) {
      await api.update({
        collection: 'study-materials',
        id: existingLesson.docs[0].id,
        data: lessonData,
        overrideAccess: true,
      })
    } else {
      await api.create({
        collection: 'study-materials',
        data: lessonData,
        overrideAccess: true,
      })
    }
  }

  // 3. Upsert SkillCourse and link studyCourseName -> COURSE_NAME (if skill_courses table is migrated)
  try {
    const slug = 'c-programming-logic-building-scratch-to-systems'
    const existingSkill = await api.find({
      collection: 'skill-courses',
      where: { slug: { equals: slug } },
      limit: 1,
      overrideAccess: true,
    })
    const skillData = {
      title: COURSE_NAME,
      subtitle:
        'Master variables, memory, pointers, recursion, structures, and logic building from scratch using industry-grade C.',
      slug,
      category: 'Coding & Programming',
      domain: 'Systems & Software Engineering',
      skillLevel: 'Beginner',
      instructorName: 'Er. Rakesh Sharma',
      instructorBio:
        'Full Stack & Systems Engineer with 7+ years mentoring students in C, C++, and memory architecture.',
      thumbnail: 'https://images.unsplash.com/photo-1555066931-4365d14bab8c?auto=format&fit=crop&w=800&q=80',
      toolsCovered: ['VS Code', 'GCC Compiler', 'GDB Debugger', 'Terminal'],
      hardwareReq: 'Laptop or Desktop with min 4GB RAM (Windows / Mac / Linux)',
      certificateIncluded: true,
      highlights: [
        '14 structured modules covering C from fundamentals to Pointers, Recursion, Structures & Enums.',
        'Code examples and Hinglish explanations imported directly from course documentation.',
        'Structured content managed by Content Manager and unlocked upon purchase.',
      ],
      studyCourseName: COURSE_NAME,
      planName: '3 Months Foundation Plan',
      durationLabel: '3 Months Access',
      validityDays: 90,
      regularPrice: 3499,
      salePrice: 1299,
      razorpayEnabled: true,
      status: 'published',
    }

    if (existingSkill.docs[0]) {
      await api.update({ collection: 'skill-courses', id: existingSkill.docs[0].id, data: skillData, overrideAccess: true })
    } else {
      await api.create({ collection: 'skill-courses', data: skillData, overrideAccess: true })
    }
  } catch (err: any) {
    console.warn('Skipped SkillCourse link (run migration 20261207_040000 first):', err?.message || err)
  }

  console.log(`Fed ${modules.length} modules into StudyCourses/StudyMaterials and linked to SkillCourse "${COURSE_NAME}".`)
  process.exit(0)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
