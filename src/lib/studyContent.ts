/**
 * Study notes are web pages written in the CRM editor and shown on the public website, so the HTML is
 * rebuilt here from an allow list. Videos are YouTube links only; no video or PDF files are stored.
 */

const PLAIN_TAGS = new Set([
  'p', 'br', 'hr', 'h2', 'h3', 'h4', 'b', 'strong', 'i', 'em', 'u', 's', 'sup', 'sub', 'ul', 'ol', 'li',
  'blockquote', 'pre', 'code', 'div', 'span', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'figure', 'figcaption', 'mark',
])

const escapeText = (s: string) => s.replace(/</g, '&lt;').replace(/>/g, '&gt;')
const escapeAttr = (s: string) => s.replace(/&(?!(amp|lt|gt|quot|#\d+);)/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function attr(tag: string, name: string): string {
  const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i').exec(tag)
  return (m?.[1] ?? m?.[2] ?? m?.[3] ?? '').trim()
}

const isWebUrl = (url: string) => /^https?:\/\/[^\s]+$/i.test(url)
/** Cloudinary (https) or the API's own media files (local disk storage). */
const isImageUrl = (url: string) => isWebUrl(url) || /^\/api\/media\/file\/[^\s?#]+$/.test(url)

const COLOR = /^(#[0-9a-f]{3,8}|rgba?\(\s*[\d.%\s,]+\))$/i
const ALIGN = /^(left|center|right|justify)$/

/** One value from the tag's style attribute, only when it matches what the editor writes. */
function styleValue(tag: string, property: string, allowed: RegExp): string {
  for (const rule of attr(tag, 'style').split(';')) {
    const colon = rule.indexOf(':')
    if (colon < 0 || rule.slice(0, colon).trim().toLowerCase() !== property) continue
    const value = rule.slice(colon + 1).trim()
    if (allowed.test(value)) return value
  }
  return ''
}

const keep = (tag: string, name: string, allowed: RegExp) => {
  const value = attr(tag, name)
  return allowed.test(value) ? ` ${name}="${value}"` : ''
}

/** The few formatting attributes a note may carry; everything else is dropped. */
function formatting(name: string, raw: string): string {
  if (name === 'p' || /^h[2-4]$/.test(name)) {
    const align = styleValue(raw, 'text-align', ALIGN)
    return align ? ` style="text-align: ${align}"` : ''
  }
  if (name === 'span') {
    const color = styleValue(raw, 'color', COLOR)
    return color ? ` style="color: ${color}"` : ''
  }
  if (name === 'mark') {
    const color = [attr(raw, 'data-color'), styleValue(raw, 'background-color', COLOR)].find((v) => COLOR.test(v))
    return color ? ` data-color="${color}" style="background-color: ${color}"` : ''
  }
  if (name === 'ul') return keep(raw, 'data-type', /^taskList$/)
  if (name === 'li') return keep(raw, 'data-type', /^taskItem$/) + keep(raw, 'data-checked', /^(true|false)$/)
  if (name === 'ol') return keep(raw, 'start', /^[1-9]\d{0,3}$/)
  return ''
}

function cleanTag(raw: string): string | null {
  const m = /^<(\/?)([a-zA-Z][a-zA-Z0-9]*)(?=[\s/>])/.exec(raw)
  if (!m) return null
  const close = m[1] === '/'
  const name = m[2]!.toLowerCase()
  if (name === 'a') {
    if (close) return '</a>'
    const href = attr(raw, 'href')
    return isWebUrl(href) ? `<a href="${escapeAttr(href)}" target="_blank" rel="noopener nofollow">` : '<a>'
  }
  if (name === 'img') {
    const src = attr(raw, 'src')
    const layout = keep(raw, 'data-size', /^(small|medium)$/) + keep(raw, 'data-align', /^(center|right)$/)
    return !close && isImageUrl(src) ? `<img src="${escapeAttr(src)}" alt="${escapeAttr(attr(raw, 'alt'))}"${layout} loading="lazy">` : ''
  }
  if (!PLAIN_TAGS.has(name)) return ''
  if ((name === 'td' || name === 'th') && !close) {
    const spans = ['colspan', 'rowspan']
      .map((a) => [a, attr(raw, a)] as const)
      .filter(([, v]) => /^[1-9]\d?$/.test(v))
      .map(([a, v]) => ` ${a}="${v}"`)
      .join('')
    return `<${name}${spans}>`
  }
  return close ? `</${name}>` : `<${name}${formatting(name, raw)}>`
}

const isRichCodeDocument = (s: string) => /<style[\s>]|<script[\s>]|<!doctype\b|<html\b/i.test(s)

export function cleanNoteHtml(input: unknown): string {
  const raw = String(input ?? '')
  if (isRichCodeDocument(raw)) return raw.trim().slice(0, 200000)
  const html = raw
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|iframe|object|svg|math|template)\b[\s\S]*?<\/\1\s*>/gi, '')
  let out = ''
  let last = 0
  // Quoted attribute values may contain ">", so they are matched as a whole.
  for (const m of html.matchAll(/<\/?[a-zA-Z!](?:"[^"]*"|'[^']*'|[^<>"'])*>/g)) {
    out += escapeText(html.slice(last, m.index))
    last = m.index + m[0].length
    out += cleanTag(m[0]) ?? ''
  }
  return (out + escapeText(html.slice(last))).trim()
}

const hasMarkup = (s: string) => /<\/?(p|br|div|h[2-4]|ul|ol|li|b|i|u|strong|em|table|img|blockquote|span|a|sup|sub|hr|pre|code|s|mark)\b[^>]*>/i.test(s)

/** Notes saved before the editor were plain text; line breaks become paragraphs. */
export function noteHtml(input: unknown): string {
  const raw = String(input ?? '').trim()
  if (!raw || hasMarkup(raw) || isRichCodeDocument(raw)) return cleanNoteHtml(raw)
  return raw
    .split(/\n\s*\n/)
    .map((block) => `<p>${escapeText(block.trim()).replace(/\n/g, '<br>')}</p>`)
    .join('')
}

export const hasNoteText = (html: string) => /<img\b/i.test(html) || html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').trim().length > 0

export interface NoteVideo {
  title: string
  videoId: string
}

/** Accepts the usual YouTube address forms, or a bare video id. */
export function youtubeId(input: unknown): string | null {
  const raw = String(input ?? '').trim()
  if (/^[\w-]{11}$/.test(raw)) return raw
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  const host = url.hostname.replace(/^(www|m)\./, '')
  let id: string | null = null
  if (host === 'youtu.be') id = url.pathname.slice(1).split('/')[0] ?? null
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    id = url.pathname === '/watch' ? url.searchParams.get('v') : (/^\/(embed|shorts|live)\/([^/]+)/.exec(url.pathname)?.[2] ?? null)
  }
  return id && /^[\w-]{11}$/.test(id) ? id : null
}

export const readVideos = (value: unknown): NoteVideo[] =>
  (Array.isArray(value) ? value : [])
    .map((v) => ({ title: String(v?.title ?? '').slice(0, 160), videoId: String(v?.videoId ?? '') }))
    .filter((v) => /^[\w-]{11}$/.test(v.videoId))

/** Readable web address; the id at the end is what finds the note, so a changed title keeps old links working. */
export function noteSlug(title: unknown, id: number): string {
  const words = String(title ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70).replace(/-+$/, '')
  return `${words || 'note'}-${id}`
}
