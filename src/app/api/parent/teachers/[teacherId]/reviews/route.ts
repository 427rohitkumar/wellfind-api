import { getPayload } from 'payload'
import config from '@/payload.config'

const ONE_WEEK_MS = 7 * 24 * 60 * 60 * 1000

type ReviewDoc = {
  parentName: string
  rating: number
  comment: string
  createdAt: string | null
}

function buildBreakdown(reviews: ReviewDoc[]) {
  const counts: Record<'5' | '4' | '3' | '2' | '1', number> = {
    '5': 0,
    '4': 0,
    '3': 0,
    '2': 0,
    '1': 0,
  }
  for (const r of reviews) {
    const star = Math.min(5, Math.max(1, Math.round(r.rating))) as 1 | 2 | 3 | 4 | 5
    counts[String(star) as keyof typeof counts] += 1
  }
  return counts
}

function normalizeReviews(raw: unknown): ReviewDoc[] {
  if (!Array.isArray(raw)) return []
  return raw
    .map((r: any) => ({
      parentName: String(r?.parentName ?? 'Parent').trim() || 'Parent',
      rating: Math.min(5, Math.max(1, Math.round(Number(r?.rating ?? 5)))),
      comment: String(r?.comment ?? '').trim(),
      createdAt: r?.createdAt ? String(r.createdAt) : null,
    }))
    .filter((r) => r.comment.length > 0)
    .sort((a, b) => {
      const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0
      const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0
      return tb - ta
    })
}

async function checkReviewEligibility(payload: any, userId: number, teacherId: number) {
  const res = await payload.find({
    collection: 'demo-requests',
    where: {
      and: [
        { parentUser: { equals: userId } },
        { teacher: { equals: teacherId } },
        { bookingStatus: { equals: 'confirmed' } },
      ],
    },
    limit: 5,
    depth: 0,
    overrideAccess: true,
  })
  const docs = res.docs as any[]
  if (docs.length === 0) {
    return {
      canReview: false,
      eligibilityReason: 'Available after booking & completing 1 week of classes',
    }
  }
  for (const doc of docs) {
    const startRaw = doc.classStartedAt || doc.confirmedAt
    if (!startRaw) continue
    const startMs = new Date(startRaw).getTime()
    if (!Number.isFinite(startMs)) continue
    const elapsed = Date.now() - startMs
    if (elapsed >= ONE_WEEK_MS) {
      return { canReview: true, eligibilityReason: null }
    }
    const daysDone = Math.max(0, Math.floor(elapsed / (24 * 60 * 60 * 1000)))
    return {
      canReview: false,
      eligibilityReason: `Complete 1 week of classes to review (${daysDone}/7 days)`,
    }
  }
  return {
    canReview: false,
    eligibilityReason: 'Complete 1 week of classes after class start date to review',
  }
}

export async function GET(
  request: Request,
  context: { params: Promise<{ teacherId: string }> },
) {
  try {
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    if (!user) {
      return Response.json({ error: 'Authentication required.' }, { status: 401 })
    }
    const { teacherId } = await context.params
    const tid = Number(teacherId)
    if (!Number.isFinite(tid)) {
      return Response.json({ error: 'Invalid teacher ID.' }, { status: 400 })
    }

    const teacher = await payload.findByID({
      collection: 'teacher-profiles',
      id: tid,
      depth: 0,
      overrideAccess: true,
    })
    if (!teacher) {
      return Response.json({ error: 'Teacher not found.' }, { status: 404 })
    }

    const reviews = normalizeReviews((teacher as any).reviews)
    const reviewCount = reviews.length
    const ratingAvg = reviewCount > 0
      ? Math.round((reviews.reduce((s, r) => s + r.rating, 0) / reviewCount) * 10) / 10
      : 0
    const eligibility = await checkReviewEligibility(payload, Number(user.id), tid)

    return Response.json({
      ratingAvg,
      reviewCount,
      breakdown: buildBreakdown(reviews),
      reviews,
      ...eligibility,
    })
  }
  catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load reviews.'
    return Response.json({ error: message }, { status: 500 })
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ teacherId: string }> },
) {
  try {
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    if (!user) {
      return Response.json({ error: 'Authentication required.' }, { status: 401 })
    }
    const { teacherId } = await context.params
    const tid = Number(teacherId)
    if (!Number.isFinite(tid)) {
      return Response.json({ error: 'Invalid teacher ID.' }, { status: 400 })
    }

    const eligibility = await checkReviewEligibility(payload, Number(user.id), tid)
    if (!eligibility.canReview) {
      return Response.json(
        { error: eligibility.eligibilityReason || 'Complete at least 1 week of classes to submit a review.' },
        { status: 403 },
      )
    }

    const body = (await request.json()) as { rating?: unknown; comment?: unknown }
    const rating = Math.round(Number(body.rating))
    const comment = typeof body.comment === 'string' ? body.comment.trim() : ''
    if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
      return Response.json({ error: 'Rating must be between 1 and 5 stars.' }, { status: 400 })
    }
    if (comment.length < 3 || comment.length > 300) {
      return Response.json({ error: 'Review must be between 3 and 300 characters.' }, { status: 400 })
    }

    const teacher = await payload.findByID({
      collection: 'teacher-profiles',
      id: tid,
      depth: 0,
      overrideAccess: true,
    })
    if (!teacher) {
      return Response.json({ error: 'Teacher not found.' }, { status: 404 })
    }

    const parentName = String((user as any).name || 'Parent').trim() || 'Parent'
    const existing = normalizeReviews((teacher as any).reviews).filter(
      (r) => r.parentName.toLowerCase() !== parentName.toLowerCase(),
    )
    const updatedReviews: ReviewDoc[] = [
      {
        parentName,
        rating,
        comment,
        createdAt: new Date().toISOString(),
      },
      ...existing,
    ]
    const reviewCount = updatedReviews.length
    const ratingAvg = Math.round((updatedReviews.reduce((s, r) => s + r.rating, 0) / reviewCount) * 10) / 10

    await payload.update({
      collection: 'teacher-profiles',
      id: tid,
      data: {
        reviews: updatedReviews.map((r) => ({
          parentName: r.parentName,
          rating: r.rating,
          comment: r.comment,
          createdAt: r.createdAt,
        })),
        reviewCount,
        ratingAvg,
      },
      overrideAccess: true,
    })

    return Response.json({
      message: 'Review submitted successfully.',
      ratingAvg,
      reviewCount,
      breakdown: buildBreakdown(updatedReviews),
      reviews: updatedReviews,
      canReview: true,
      eligibilityReason: null,
    })
  }
  catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to submit review.'
    return Response.json({ error: message }, { status: 500 })
  }
}
