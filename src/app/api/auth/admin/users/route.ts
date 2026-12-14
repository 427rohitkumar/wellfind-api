import type { Payload } from 'payload'
import { getPayload } from 'payload'
import config from '@/payload.config'

import { extractRoles, getClientIP, isSuperAdminRole, rateLimit, SUPPORTED_ROLES } from '@/lib/auth'
import { syncAdminTeacherProfile, type AdminTeacherConfigInput } from '@/services/skillTeacherService'

/**
 * GET /api/auth/admin/users
 * List users. super_admin-only.
 * Supports optional query params: limit, page, role, status, search.
 */
export async function GET(request: Request): Promise<Response> {
  try {
    const payload = await getPayload({ config })

    const result: any = await (payload as any).auth({
      req: request as unknown as { headers: Headers },
      headers: request.headers,
    })
    const { user } = result

    const u = user as any
    if (!isSuperAdminRole(u)) {
      return Response.json({ error: 'Super admin access required.' }, { status: 403 })
    }

    const url = new URL(request.url)
    const limit = Math.min(parseInt(url.searchParams.get('limit') || '10', 10), 100)
    const page = Math.max(parseInt(url.searchParams.get('page') || '1', 10), 1)
    const role = url.searchParams.get('role')
    const status = url.searchParams.get('status')
    const search = url.searchParams.get('search')

    const andConditions: any[] = []
    if (role && role !== 'all') {
      andConditions.push({ or: [{ role: { equals: role } }, { roles: { contains: role } }] })
    }
    if (status && status !== 'all') {
      andConditions.push({ status: { equals: status } })
    }
    if (search && search.trim()) {
      const q = search.trim()
      andConditions.push({ or: [{ email: { contains: q } }, { fullName: { contains: q } }] })
    }
    const where: any = andConditions.length > 0 ? { and: andConditions } : {}

    const usersResult = await payload.find({
      collection: 'users',
      limit,
      page,
      where,
      sort: '-createdAt',
    })

    const userIds = usersResult.docs.map((d: any) => d.id)
    const profileMap = new Map<string, any>()
    if (userIds.length > 0) {
      const profilesRes = await (payload as any).find({
        collection: 'teacher-profiles',
        where: { user: { in: userIds } },
        limit: userIds.length,
        depth: 0,
        overrideAccess: true,
      })
      for (const p of profilesRes.docs || []) {
        const uid = typeof p.user === 'object' && p.user ? p.user.id : p.user
        if (uid != null) {
          profileMap.set(String(uid), {
            id: p.id,
            teacherCategory: p.teacherCategory || 'normal',
            skillTrack: p.skillTrack || 'IT',
            skills: Array.isArray(p.skills) ? p.skills : [],
            assignedSkillCourseIds: Array.isArray(p.assignedSkillCourseIds)
              ? p.assignedSkillCourseIds
              : [],
          })
        }
      }
    }

    const mappedUsers = usersResult.docs.map((doc: any) => ({
      id: doc.id,
      email: doc.email,
      role: doc.role,
      roles: extractRoles(doc.roles, doc.role),
      contentClasses: Array.isArray(doc.contentClasses) ? doc.contentClasses : [],
      fullName: doc.fullName || null,
      phone: doc.phone || null,
      status: doc.status,
      teacherProfile: profileMap.get(String(doc.id)) || null,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    }))

    return Response.json({
      users: mappedUsers,
      docs: mappedUsers,
      totalDocs: usersResult.totalDocs,
      totalPages: usersResult.totalPages,
      page: usersResult.page,
      limit: usersResult.limit,
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    return Response.json({ error: message }, { status: 500 })
  }
}

/**
 * POST /api/auth/admin/users
 * Create a new user account. super_admin-only.
 * Does not allow public registration.
 * Supported roles: super_admin, teacher.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const payload = await getPayload({ config })

    const result: any = await (payload as any).auth({
      req: request as unknown as { headers: Headers },
      headers: request.headers,
    })
    const { user } = result

    const u = user as any
    if (!isSuperAdminRole(u)) {
      return Response.json({ error: 'Super admin access required.' }, { status: 403 })
    }

    let body: {
      email?: string
      password?: string
      role?: string
      roles?: string[]
      contentClasses?: string[]
      status?: string
      waiveRegistrationFee?: boolean
      teacherConfig?: AdminTeacherConfigInput
    }
    try {
      body = await request.json()
    } catch {
      return Response.json({ error: 'Invalid request body.' }, { status: 400 })
    }

    const { email, password, role, roles, contentClasses, status, waiveRegistrationFee, teacherConfig } = body

    if (!email || typeof email !== 'string') {
      return Response.json({ error: 'Email is required.' }, { status: 400 })
    }
    if (!password || typeof password !== 'string' || password.length < 8) {
      return Response.json(
        { error: 'Password must be at least 8 characters.' },
        { status: 400 }
      )
    }

    // Check if email already exists
    const existing = await payload.find({
      collection: 'users',
      where: { email: { equals: email } },
      limit: 1,
    })

    if (existing.docs.length > 0) {
      return Response.json({ error: 'A user with this email already exists.' }, { status: 409 })
    }

    // Validate role
    const validRoles = SUPPORTED_ROLES
    const userRole = role && validRoles.includes(role as any) ? (role as typeof validRoles[number]) : 'teacher'
    const validatedRoles = Array.isArray(roles) && roles.length > 0
      ? roles.filter((r) => validRoles.includes(r as any))
      : [userRole]

    // Validate status — active, blocked, suspended
    const validStatuses = ['active', 'blocked', 'suspended'] as const
    const userStatus = status && validStatuses.includes(status as any) ? (status as typeof validStatuses[number]) : 'active'

    // Create user — Payload hashes the password automatically
    const newUser = await (payload as any).create({
      collection: 'users',
      data: {
        email,
        password,
        role: userRole,
        roles: validatedRoles,
        contentClasses: Array.isArray(contentClasses) ? contentClasses : [],
        status: userStatus,
      },
    })

    const createdRoles = extractRoles(newUser.roles, newUser.role)
    let teacherProfileSummary: Record<string, unknown> | null = null
    if (createdRoles.includes('teacher') && teacherConfig) {
      const synced = await syncAdminTeacherProfile(
        payload,
        newUser,
        u.id,
        teacherConfig,
        waiveRegistrationFee,
      )
      if (synced) {
        teacherProfileSummary = {
          id: synced.id,
          teacherCategory: synced.teacherCategory || 'normal',
          skillTrack: synced.skillTrack || 'IT',
          skills: Array.isArray(synced.skills) ? synced.skills : [],
          assignedSkillCourseIds: Array.isArray(synced.assignedSkillCourseIds)
            ? synced.assignedSkillCourseIds
            : [],
        }
      }
    }

    return Response.json({
      message: 'User created successfully.',
      user: {
        id: newUser.id,
        email: newUser.email,
        role: newUser.role,
        roles: createdRoles,
        contentClasses: Array.isArray(newUser.contentClasses) ? newUser.contentClasses : [],
        status: newUser.status,
        teacherProfile: teacherProfileSummary,
        createdAt: newUser.createdAt,
      },
    }, { status: 201 })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    return Response.json({ error: message }, { status: 500 })
  }
}