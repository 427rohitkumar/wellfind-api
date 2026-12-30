import crypto from 'crypto'
import type { Payload } from 'payload'
import { getFieldsToSign, jwtSign } from 'payload'
import { isValidPhoneNumber, normalizePhoneNumber } from '@/collections/StudentEnquiries'
import { extractRoles } from '@/lib/auth'
import { permissionsFor } from '@/lib/permissions'
import {
  consumeEmailSignupToken,
  consumeGoogleSignupToken,
  consumePhoneSignupToken,
  createEmailChallenge,
  createPhoneChallenge,
  issueEmailSignupToken,
  issueGoogleSignupToken,
  issuePhoneSignupToken,
  phoneLookupKey,
  verifyEmailChallenge,
  verifyPhoneChallenge,
} from '@/lib/phoneOtp'

export type SelfSignupRole = 'teacher' | 'student'

const TOKEN_EXPIRATION_SECONDS = 60 * 60 * 24 * 30

function hashMpin(secret: string, salt: string, mpin: string): string {
  return crypto.createHmac('sha256', secret).update(`${salt}:${mpin}`).digest('hex')
}

function verifyMpinHash(secret: string, salt: string, mpin: string, expectedHex: string): boolean {
  const actual = Buffer.from(hashMpin(secret, salt, mpin), 'hex')
  const expected = Buffer.from(expectedHex, 'hex')
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected)
}

function assertValidMpin(rawMpin: unknown): string {
  const mpin = String(rawMpin ?? '').trim()
  if (!/^\d{4}$/.test(mpin)) {
    throw new Error('MPIN must be a 4-digit number.')
  }
  return mpin
}

function isEmailIdentifier(raw: string): boolean {
  return String(raw ?? '').includes('@')
}

function parseAndNormalizeEmail(rawEmail: string): string {
  const normalized = String(rawEmail ?? '').trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    throw new Error('Please enter a valid email address.')
  }
  return normalized
}

export async function findUserByEmail(payload: Payload, normalizedEmail: string): Promise<any | null> {
  const res = await (payload as any).find({
    collection: 'users',
    where: { email: { equals: normalizedEmail } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return res.docs[0] ?? null
}

async function findUserByIdentifier(payload: Payload, rawIdentifier: string) {
  const trimmed = String(rawIdentifier ?? '').trim()
  if (isEmailIdentifier(trimmed)) {
    const email = parseAndNormalizeEmail(trimmed)
    const user = await findUserByEmail(payload, email)
    return { type: 'email' as const, normalized: email, user }
  }
  const phone = parseAndNormalizePhone(trimmed)
  const user = await findUserByPhone(payload, phone)
  return { type: 'phone' as const, normalized: phone, user }
}
export function parseAndNormalizePhone(rawPhone: string): string {
  const trimmed = String(rawPhone ?? '').trim()
  if (!trimmed || !isValidPhoneNumber(trimmed)) {
    throw new Error('Please enter a valid phone number.')
  }
  return normalizePhoneNumber(trimmed)
}

/**
 * Finds an existing user by phone number (with fallback to teacher-enquiries.mobileNumber).
 */
export async function findUserByPhone(payload: Payload, normalizedPhone: string): Promise<any | null> {
  const tail10 = phoneLookupKey(normalizedPhone)
  const userRes = await (payload as any).find({
    collection: 'users',
    where: {
      or: [
        { phone: { equals: normalizedPhone } },
        ...(tail10.length === 10 ? [{ phone: { like: tail10 } }] : []),
      ],
    },
    limit: 2,
    depth: 0,
    overrideAccess: true,
  })

  if (userRes.docs.length > 0) {
    return userRes.docs[0]
  }

  const enqRes = await (payload as any).find({
    collection: 'teacher-enquiries',
    where: {
      or: [
        { mobileNumber: { equals: normalizedPhone } },
        ...(tail10.length === 10 ? [{ mobileNumber: { like: tail10 } }] : []),
      ],
    },
    limit: 2,
    depth: 1,
    overrideAccess: true,
  })

  if (enqRes.docs.length === 1 && enqRes.docs[0]?.teacherUser) {
    const tu = enqRes.docs[0].teacherUser
    return typeof tu === 'object'
      ? tu
      : await (payload as any).findByID({ collection: 'users', id: tu, depth: 0, overrideAccess: true })
  }

  return null
}

export async function sendPhoneOtp(payload: Payload, rawIdentifier: string) {
  const { type, normalized, user: existingUser } = await findUserByIdentifier(payload, rawIdentifier)
  if (type === 'email') {
    const { mode, expiresInSeconds } = await createEmailChallenge(normalized, async (to, code) => {
      await payload.sendEmail({
        to,
        subject: 'Your Wellfind Academic verification code',
        text: `Your 4-digit Wellfind Academic OTP is ${code}. It is valid for 10 minutes.`,
        html: `<div style="font-family:sans-serif;padding:16px"><h2>Wellfind Academic</h2><p>Your 4-digit verification code is:</p><p style="font-size:28px;font-weight:bold;letter-spacing:6px;color:#0D9488">${code}</p><p>This code is valid for 10 minutes.</p></div>`,
      })
    })
    return {
      message: 'OTP sent to your email address.',
      phone: normalized,
      type,
      isNewUser: !existingUser,
      otpLength: 4,
      mode,
      expiresInSeconds,
    }
  }
  const { mode, expiresInSeconds } = await createPhoneChallenge(normalized)

  return {
    message: mode === 'static' ? 'OTP sent (static mode).' : 'OTP sent to your phone number.',
    phone: normalized,
    type,
    isNewUser: !existingUser,
    otpLength: 4,
    mode,
    expiresInSeconds,
  }
}

async function buildAuthSession(payload: Payload, user: any, isNewUser: boolean) {
  const collectionConfig = payload.collections?.users?.config
  let sid: string | undefined

  if (collectionConfig?.auth?.useSessions) {
    sid = crypto.randomUUID()
    const now = new Date()
    const tokenExpMs = (collectionConfig.auth.tokenExpiration ?? TOKEN_EXPIRATION_SECONDS) * 1000
    const expiresAt = new Date(now.getTime() + tokenExpMs)
    const activeSessions = Array.isArray(user.sessions)
      ? user.sessions.filter((s: any) => new Date(s?.expiresAt) > now)
      : []
    activeSessions.push({ id: sid, createdAt: now, expiresAt })

    await (payload.db as any).updateOne({
      id: user.id,
      collection: 'users',
      data: { ...user, sessions: activeSessions, updatedAt: null },
      returning: false,
    })
  }

  const fieldsToSign = collectionConfig
    ? getFieldsToSign({
        collectionConfig,
        email: user.email,
        ...(sid ? { sid } : {}),
        user,
      })
    : {
        id: user.id,
        collection: 'users',
        email: user.email,
        ...(sid ? { sid } : {}),
      }

  const { token, exp } = await jwtSign({
    fieldsToSign,
    secret: payload.secret,
    tokenExpiration: collectionConfig?.auth?.tokenExpiration ?? TOKEN_EXPIRATION_SECONDS,
  })

  const roles = extractRoles(user.roles, user.role)
  return {
    message: isNewUser ? 'Account created and signed in.' : 'Login successful.',
    isNewUser,
    needsRole: false,
    token,
    exp: exp ?? null,
    rememberMe: true,
    user: {
      id: user.id,
      email: user.email,
      phone: user.phone ?? null,
      role: user.role,
      roles,
      status: user.status,
      hasMpin: Boolean(user.mpinHash),
      avatar: user.avatar ?? null,
      name: user.fullName ?? null,
      permissions: permissionsFor({ role: user.role, status: user.status }),
    },
  }
}

export async function checkPhoneStatus(payload: Payload, rawIdentifier: string) {
  const { type, normalized, user: existingUser } = await findUserByIdentifier(payload, rawIdentifier)
  if (existingUser && (existingUser.status === 'blocked' || existingUser.status === 'suspended' || existingUser.deletedAt)) {
    throw new Error('Account is not active. Please contact support.')
  }
  return {
    type,
    phone: normalized,
    exists: Boolean(existingUser),
    hasMpin: Boolean(existingUser?.mpinHash),
    authProvider: existingUser?.authProvider ?? null,
  }
}

export async function loginWithMpin(payload: Payload, rawIdentifier: string, rawMpin: unknown) {
  const mpin = assertValidMpin(rawMpin)
  const { user } = await findUserByIdentifier(payload, rawIdentifier)
  if (!user) {
    throw new Error('Account not found for this phone number or email.')
  }
  if (user.status === 'blocked' || user.status === 'suspended' || user.deletedAt) {
    throw new Error('Account is not active. Please contact support.')
  }
  if (!user.mpinHash) {
    throw new Error('MPIN is not set for this account. Please verify with OTP or continue with Google.')
  }
  const salt = String(user.id)
  if (!verifyMpinHash(payload.secret, salt, mpin, String(user.mpinHash))) {
    throw new Error('Incorrect 4-digit MPIN.')
  }
  return buildAuthSession(payload, user, false)
}

export async function setUserMpin(payload: Payload, userId: number | string, rawMpin: unknown) {
  const mpin = assertValidMpin(rawMpin)
  const mpinHash = hashMpin(payload.secret, String(userId), mpin)
  await (payload as any).update({
    collection: 'users',
    id: userId,
    data: { mpinHash },
    overrideAccess: true,
  })
  return { message: '4-digit MPIN saved.', hasMpin: true }
}

export async function verifyPhoneOtp(
  payload: Payload,
  input: {
    phone: string
    otp?: string
    signupToken?: string
    role?: string
    fullName?: string
  },
) {
  const { type, normalized, user: existingUser } = await findUserByIdentifier(payload, input.phone)
  const hasSignupToken = Boolean(input.signupToken && String(input.signupToken).trim())

  if (hasSignupToken) {
    if (type === 'email') consumeEmailSignupToken(String(input.signupToken).trim(), normalized)
    else consumePhoneSignupToken(String(input.signupToken).trim(), normalized)
  } else {
    if (type === 'email') verifyEmailChallenge(normalized, String(input.otp ?? ''))
    else verifyPhoneChallenge(normalized, String(input.otp ?? ''))
  }

  let user = existingUser
  if (user) {
    if (user.status === 'blocked' || user.status === 'suspended' || user.deletedAt) {
      throw new Error('Account is not active. Please contact support.')
    }
    return buildAuthSession(payload, user, false)
  }

  const chosenRole = input.role === 'teacher' || input.role === 'student' ? (input.role as SelfSignupRole) : null
  if (!chosenRole) {
    const signupToken = type === 'email' ? issueEmailSignupToken(normalized) : issuePhoneSignupToken(normalized)
    return {
      message: `${type === 'email' ? 'Email' : 'Phone'} verified. Please select your role to continue.`,
      isNewUser: true,
      needsRole: true,
      signupToken,
      phone: normalized,
    }
  }

  const randomPassword = crypto.randomBytes(24).toString('hex')
  const emailValue = type === 'email'
    ? normalized
    : `phone.${normalized.replace(/\D/g, '')}.${crypto.randomBytes(3).toString('hex')}@phone.wellfindacademic.local`

  user = await (payload as any).create({
    collection: 'users',
    data: {
      email: emailValue,
      ...(type === 'phone' ? { phone: normalized } : {}),
      fullName: String(input.fullName ?? '').trim() || undefined,
      role: chosenRole,
      roles: [chosenRole],
      authProvider: type,
      status: 'active',
      password: randomPassword,
    },
    context: { skipAccountMail: true },
    overrideAccess: true,
  })

  return buildAuthSession(payload, user, true)
}

export async function authenticateWithGoogle(
  payload: Payload,
  input: {
    idToken?: string
    signupToken?: string
    role?: string
    fullName?: string
  },
) {
  if (input.signupToken && String(input.signupToken).trim()) {
    const profile = consumeGoogleSignupToken(String(input.signupToken).trim())
    const chosenRole = input.role === 'teacher' || input.role === 'student' ? (input.role as SelfSignupRole) : null
    if (!chosenRole) {
      throw new Error('Please select your role to continue.')
    }
    const existing = await findUserByEmail(payload, profile.email)
    if (existing) {
      return buildAuthSession(payload, existing, false)
    }
    const user = await (payload as any).create({
      collection: 'users',
      data: {
        email: profile.email,
        googleId: profile.googleId,
        fullName: String(input.fullName ?? '').trim() || profile.fullName || undefined,
        role: chosenRole,
        roles: [chosenRole],
        authProvider: 'google',
        status: 'active',
        password: crypto.randomBytes(24).toString('hex'),
      },
      context: { skipAccountMail: true },
      overrideAccess: true,
    })
    return buildAuthSession(payload, user, true)
  }

  const idToken = String(input.idToken ?? '').trim()
  if (!idToken) {
    throw new Error('Google idToken is required.')
  }
  const verifyRes = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`)
  if (!verifyRes.ok) {
    throw new Error('Google token verification failed. Please try again.')
  }
  const info = (await verifyRes.json()) as {
    sub?: string
    email?: string
    email_verified?: string | boolean
    name?: string
    picture?: string
  }
  if (!info.email || !info.sub || (info.email_verified !== true && info.email_verified !== 'true')) {
    throw new Error('Verified Google email is required.')
  }
  const normalizedEmail = info.email.trim().toLowerCase()
  const existing = await findUserByEmail(payload, normalizedEmail)
  if (existing) {
    if (existing.status === 'blocked' || existing.status === 'suspended' || existing.deletedAt) {
      throw new Error('Account is not active. Please contact support.')
    }
    if (!existing.googleId) {
      await (payload as any).update({
        collection: 'users',
        id: existing.id,
        data: { googleId: info.sub },
        overrideAccess: true,
      })
    }
    return buildAuthSession(payload, existing, false)
  }

  const signupToken = issueGoogleSignupToken({
    email: normalizedEmail,
    googleId: info.sub,
    fullName: info.name,
    picture: info.picture,
  })
  return {
    message: 'Google account verified. Please select your role to continue.',
    isNewUser: true,
    needsRole: true,
    signupToken,
    email: normalizedEmail,
    name: info.name ?? null,
  }
}
