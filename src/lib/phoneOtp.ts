import crypto from 'crypto'
import { compareOTP, generateOTP, hashOTP } from '@/lib/otp'

export type PhoneOtpMode = 'static' | '2factor'

export interface PhoneOtpConfig {
  mode: PhoneOtpMode
  staticCode: string
  twoFactorApiKey: string
  expiryMinutes: number
  maxAttempts: number
}

interface ChallengeEntry {
  otpHash: string
  expiresAt: number
  attempts: number
  lastSentAt: number
}

interface SignupTokenEntry {
  phone: string
  expiresAt: number
}

const globalForPhoneOtp = globalThis as unknown as {
  __wfPhoneChallengeStore?: Map<string, ChallengeEntry>
  __wfPhoneSignupTokenStore?: Map<string, SignupTokenEntry>
}

const challengeStore = (globalForPhoneOtp.__wfPhoneChallengeStore ??= new Map<string, ChallengeEntry>())
const signupTokenStore = (globalForPhoneOtp.__wfPhoneSignupTokenStore ??= new Map<string, SignupTokenEntry>())

const RESEND_COOLDOWN_MS = 30 * 1000
const SIGNUP_TOKEN_TTL_MS = 15 * 60 * 1000

/**
 * Reads Phone OTP configuration from environment variables.
 * Defaults to `static` mode with `1234` so dev/staging flows work without an SMS provider.
 */
export function getPhoneOtpConfig(): PhoneOtpConfig {
  const rawMode = String(process.env.PHONE_OTP_MODE ?? 'static').trim().toLowerCase()
  const mode: PhoneOtpMode = rawMode === '2factor' ? '2factor' : 'static'

  const rawStatic = String(process.env.PHONE_OTP_STATIC_CODE ?? '1234').trim()
  const staticCode = /^\d{4}$/.test(rawStatic) ? rawStatic : '1234'

  const expiryParsed = Number(process.env.OTP_EXPIRY_MINUTES ?? 10)
  const attemptsParsed = Number(process.env.OTP_MAX_ATTEMPTS ?? 5)

  return {
    mode,
    staticCode,
    twoFactorApiKey: String(process.env.TWOFACTOR_API_KEY ?? '').trim(),
    expiryMinutes: Number.isFinite(expiryParsed) && expiryParsed > 0 ? expiryParsed : 10,
    maxAttempts: Number.isFinite(attemptsParsed) && attemptsParsed > 0 ? attemptsParsed : 5,
  }
}

/**
 * Extracts a canonical 10-digit key for Indian phone numbers (or full digits otherwise).
 */
export function phoneLookupKey(normalizedPhone: string): string {
  const digits = normalizedPhone.replace(/\D/g, '')
  return digits.length >= 10 ? digits.slice(-10) : digits
}

/**
 * Delivers an OTP code according to the configured PHONE_OTP_MODE.
 */
async function deliverPhoneOtp(normalizedPhone: string, code: string, config: PhoneOtpConfig): Promise<void> {
  if (config.mode === 'static') {
    return
  }

  if (!config.twoFactorApiKey) {
    throw new Error('TWOFACTOR_API_KEY is not configured for 2factor phone OTP mode.')
  }

  const digits10 = phoneLookupKey(normalizedPhone)
  const url = `https://2factor.in/API/V1/${encodeURIComponent(config.twoFactorApiKey)}/SMS/${encodeURIComponent(digits10)}/${encodeURIComponent(code)}`
  const res = await fetch(url, { method: 'GET' })
  if (!res.ok) {
    throw new Error(`Failed to send SMS OTP (status ${res.status}).`)
  }
}

/**
 * Creates and stores a hashed 4-digit OTP challenge for a normalized phone number.
 */
export async function createPhoneChallenge(normalizedPhone: string): Promise<{
  mode: PhoneOtpMode
  expiresInSeconds: number
}> {
  const config = getPhoneOtpConfig()
  const key = phoneLookupKey(normalizedPhone)
  const now = Date.now()
  const existing = challengeStore.get(key)

  if (config.mode !== 'static' && existing && now - existing.lastSentAt < RESEND_COOLDOWN_MS) {
    const waitSec = Math.ceil((RESEND_COOLDOWN_MS - (now - existing.lastSentAt)) / 1000)
    throw new Error(`Please wait ${waitSec}s before requesting another OTP.`)
  }

  const code = config.mode === 'static' ? config.staticCode : generateOTP()
  await deliverPhoneOtp(normalizedPhone, code, config)

  const expiresInSeconds = config.expiryMinutes * 60
  challengeStore.set(key, {
    otpHash: hashOTP(code, key),
    expiresAt: now + expiresInSeconds * 1000,
    attempts: 0,
    lastSentAt: now,
  })

  return { mode: config.mode, expiresInSeconds }
}

/**
 * Verifies a 4-digit OTP against the stored challenge for the phone number.
 */
export function verifyPhoneChallenge(normalizedPhone: string, otp: string): void {
  const trimmedOtp = String(otp ?? '').trim()
  if (!/^\d{4}$/.test(trimmedOtp)) {
    throw new Error('Please enter a valid 4-digit OTP.')
  }

  const config = getPhoneOtpConfig()
  const key = phoneLookupKey(normalizedPhone)
  const entry = challengeStore.get(key)
  const now = Date.now()

  if (!entry) {
    throw new Error('No active OTP found. Please request a new OTP.')
  }
  if (now > entry.expiresAt) {
    challengeStore.delete(key)
    throw new Error('OTP has expired. Please request a new OTP.')
  }
  if (entry.attempts >= config.maxAttempts) {
    challengeStore.delete(key)
    throw new Error('Too many incorrect OTP attempts. Please request a new OTP.')
  }

  const isMatch = compareOTP(trimmedOtp, key, entry.otpHash)
  if (!isMatch) {
    entry.attempts += 1
    throw new Error('Invalid OTP. Please try again.')
  }

  challengeStore.delete(key)
}

/**
 * Issues a short-lived token after OTP verification so new users can pick their role without re-entering OTP.
 */
export function issuePhoneSignupToken(normalizedPhone: string): string {
  const token = crypto.randomBytes(24).toString('hex')
  signupTokenStore.set(token, {
    phone: normalizedPhone,
    expiresAt: Date.now() + SIGNUP_TOKEN_TTL_MS,
  })
  return token
}

/**
 * Consumes a previously issued signup token and returns its verified normalized phone number.
 */
export function consumePhoneSignupToken(token: string, normalizedPhone: string): void {
  const entry = signupTokenStore.get(token)
  if (!entry || Date.now() > entry.expiresAt || phoneLookupKey(entry.phone) !== phoneLookupKey(normalizedPhone)) {
    if (entry) signupTokenStore.delete(token)
    throw new Error('Verification session expired. Please verify your phone number again.')
  }
  signupTokenStore.delete(token)
}

export interface GoogleSignupPayload {
  email: string
  googleId: string
  fullName?: string
  picture?: string
}

const globalForGoogleSignup = globalThis as unknown as {
  __wfGoogleSignupTokenStore?: Map<string, { payload: GoogleSignupPayload; expiresAt: number }>
}
const googleSignupStore = (globalForGoogleSignup.__wfGoogleSignupTokenStore ??= new Map())

export async function createEmailChallenge(
  email: string,
  sendMail: (to: string, code: string) => Promise<void>,
): Promise<{ mode: 'smtp'; expiresInSeconds: number }> {
  const config = getPhoneOtpConfig()
  const key = `email:${email.trim().toLowerCase()}`
  const now = Date.now()
  const existing = challengeStore.get(key)
  if (existing && now - existing.lastSentAt < RESEND_COOLDOWN_MS) {
    const waitSec = Math.ceil((RESEND_COOLDOWN_MS - (now - existing.lastSentAt)) / 1000)
    throw new Error(`Please wait ${waitSec}s before requesting another OTP.`)
  }
  const code = generateOTP()
  await sendMail(email, code)
  const expiresInSeconds = config.expiryMinutes * 60
  challengeStore.set(key, {
    otpHash: hashOTP(code, key),
    expiresAt: now + expiresInSeconds * 1000,
    attempts: 0,
    lastSentAt: now,
  })
  return { mode: 'smtp', expiresInSeconds }
}

export function verifyEmailChallenge(email: string, otp: string): void {
  const trimmedOtp = String(otp ?? '').trim()
  if (!/^\d{4}$/.test(trimmedOtp)) {
    throw new Error('Please enter a valid 4-digit OTP.')
  }
  const config = getPhoneOtpConfig()
  const key = `email:${email.trim().toLowerCase()}`
  const entry = challengeStore.get(key)
  const now = Date.now()
  if (!entry) throw new Error('No active OTP found. Please request a new OTP.')
  if (now > entry.expiresAt) {
    challengeStore.delete(key)
    throw new Error('OTP has expired. Please request a new OTP.')
  }
  if (entry.attempts >= config.maxAttempts) {
    challengeStore.delete(key)
    throw new Error('Too many incorrect OTP attempts. Please request a new OTP.')
  }
  if (!compareOTP(trimmedOtp, key, entry.otpHash)) {
    entry.attempts += 1
    throw new Error('Invalid OTP. Please try again.')
  }
  challengeStore.delete(key)
}

export function issueEmailSignupToken(email: string): string {
  const token = crypto.randomBytes(24).toString('hex')
  signupTokenStore.set(token, { phone: `email:${email.trim().toLowerCase()}`, expiresAt: Date.now() + SIGNUP_TOKEN_TTL_MS })
  return token
}

export function consumeEmailSignupToken(token: string, email: string): void {
  const entry = signupTokenStore.get(token)
  const expected = `email:${email.trim().toLowerCase()}`
  if (!entry || Date.now() > entry.expiresAt || entry.phone !== expected) {
    if (entry) signupTokenStore.delete(token)
    throw new Error('Verification session expired. Please verify your email again.')
  }
  signupTokenStore.delete(token)
}

export function issueGoogleSignupToken(data: GoogleSignupPayload): string {
  const token = crypto.randomBytes(24).toString('hex')
  googleSignupStore.set(token, { payload: data, expiresAt: Date.now() + SIGNUP_TOKEN_TTL_MS })
  return token
}

export function consumeGoogleSignupToken(token: string): GoogleSignupPayload {
  const entry = googleSignupStore.get(token)
  if (!entry || Date.now() > entry.expiresAt) {
    if (entry) googleSignupStore.delete(token)
    throw new Error('Google sign-in session expired. Please sign in with Google again.')
  }
  googleSignupStore.delete(token)
  return entry.payload
}
