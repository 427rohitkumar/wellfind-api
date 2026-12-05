/** Last 10 digits, so "+91 98..." and "98..." compare equal. */
export const normalizePhone10 = (v: unknown): string => {
  const digits = String(v ?? '').replace(/\D/g, '')
  return digits.length >= 10 ? digits.slice(-10) : digits
}

/** The number in the form wa.me needs; empty when it is not a usable number. */
export function normalizeWhatsappPhone(raw: unknown): string {
  const digits = String(raw || '').replace(/\D/g, '')
  if (digits.length === 10) return `91${digits}`
  if (digits.length >= 11 && digits.length <= 15) return digits
  return ''
}
