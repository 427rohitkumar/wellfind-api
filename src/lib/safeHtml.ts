/**
 * Question prompts and paper instructions are written in a small rich text editor and shown as HTML
 * to staff, teachers and students. Only plain formatting tags survive, always without attributes.
 */
const ALLOWED = new Set(['b', 'i', 'u', 'strong', 'em', 'p', 'br', 'ul', 'ol', 'li', 'sup', 'sub', 'div', 'span'])

const escapeText = (s: string) => s.replace(/</g, '&lt;')

export function safeHtml(input: unknown): string {
  const html = String(input ?? '').replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, '')
  let out = ''
  let last = 0
  for (const m of html.matchAll(/<[^<>]*>/g)) {
    out += escapeText(html.slice(last, m.index))
    last = m.index + m[0].length
    const tag = /^<(\/?)([a-zA-Z][a-zA-Z0-9]*)(?=[\s/>])/.exec(m[0])
    if (tag && ALLOWED.has(tag[2]!.toLowerCase())) out += `<${tag[1]}${tag[2]!.toLowerCase()}>`
    // Any other well-formed tag or comment is dropped; "< 5 and >" stays as text.
    else if (!tag && !/^<[/!]/.test(m[0])) out += escapeText(m[0])
  }
  return out + escapeText(html.slice(last))
}
