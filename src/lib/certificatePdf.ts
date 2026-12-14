import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from 'pdf-lib'
import qrcode from 'qrcode-generator'
import sharp from 'sharp'

/**
 * One-page A4 landscape certificate:
 * Deep navy outer frame, sweeping teal-gold corner ribbons, double notched gold border,
 * gold ornamental flourishes, mint notched course plaque, 3-column metadata strip, and QR.
 */

export interface CertificatePdfData {
  certificateId: string
  studentName: string
  courseName: string
  completionDate: string | Date
  issueDate: string | Date
  signatoryName: string
  signatoryDesignation: string
  verificationUrl: string
}

const WIDTH = 841.89
const HEIGHT = 595.28
const NAVY = rgb(0x0a / 255, 0x22 / 255, 0x39 / 255)
const TEAL = rgb(0x1b / 255, 0x8a / 255, 0x8f / 255)
const SLATE = rgb(0x24 / 255, 0x34 / 255, 0x47 / 255)
const GOLD = rgb(0xc5 / 255, 0x9b / 255, 0x38 / 255)
const MUTED = rgb(0x53 / 255, 0x64 / 255, 0x7d / 255)

let cachedBackgroundPng: Promise<Buffer> | null = null

function buildBackgroundSvg(): string {
  // 2x A4 landscape (1684 x 1191) for crisp curves and smooth gradients
  const w = 1684
  const h = 1191
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <radialGradient id="paper" cx="50%" cy="48%" r="65%">
      <stop offset="0%" stop-color="#FDFCF9"/>
      <stop offset="70%" stop-color="#FAF7F0"/>
      <stop offset="100%" stop-color="#F3EFE4"/>
    </radialGradient>
    <linearGradient id="ribbonTL1" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#042636"/>
      <stop offset="55%" stop-color="#0C5D6B"/>
      <stop offset="100%" stop-color="#28A9AB"/>
    </linearGradient>
    <linearGradient id="ribbonTL2" x1="0%" y1="100%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#084454"/>
      <stop offset="50%" stop-color="#198D92"/>
      <stop offset="100%" stop-color="#76E3DC"/>
    </linearGradient>
    <linearGradient id="ribbonBR1" x1="100%" y1="100%" x2="0%" y2="0%">
      <stop offset="0%" stop-color="#042636"/>
      <stop offset="55%" stop-color="#0C5D6B"/>
      <stop offset="100%" stop-color="#28A9AB"/>
    </linearGradient>
    <linearGradient id="ribbonBR2" x1="100%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#084454"/>
      <stop offset="50%" stop-color="#198D92"/>
      <stop offset="100%" stop-color="#76E3DC"/>
    </linearGradient>
    <linearGradient id="goldFade" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#C59B38" stop-opacity="0"/>
      <stop offset="22%" stop-color="#C59B38" stop-opacity="0.85"/>
      <stop offset="50%" stop-color="#D7B254" stop-opacity="1"/>
      <stop offset="78%" stop-color="#C59B38" stop-opacity="0.85"/>
      <stop offset="100%" stop-color="#C59B38" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="plaqueBg" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#DCECEB"/>
      <stop offset="50%" stop-color="#EDF6F5"/>
      <stop offset="100%" stop-color="#DCECEB"/>
    </linearGradient>
    <clipPath id="innerClip">
      <rect x="34" y="34" width="${w - 68}" height="${h - 68}"/>
    </clipPath>
  </defs>

  <!-- Outer deep navy frame -->
  <rect x="0" y="0" width="${w}" height="${h}" fill="#07253B"/>
  <!-- Thin white reveal -->
  <rect x="26" y="26" width="${w - 52}" height="${h - 52}" fill="#FFFFFF"/>
  <!-- Warm ivory certificate body -->
  <rect x="34" y="34" width="${w - 68}" height="${h - 68}" fill="url(#paper)"/>

  <!-- Sweeping corner ribbons (clipped inside white reveal) -->
  <g clip-path="url(#innerClip)">
    <!-- Top-left corner ribbon -->
    <path d="M 34,34 L 350,34 C 225,90 135,165 34,280 Z" fill="url(#ribbonTL1)"/>
    <path d="M 34,34 L 250,34 C 175,108 115,168 34,235 Z" fill="url(#ribbonTL2)" opacity="0.72"/>
    <path d="M 350,34 C 225,90 135,165 34,280" fill="none" stroke="#C79F3E" stroke-width="3.2"/>

    <!-- Bottom-right corner ribbon -->
    <path d="M ${w - 34},${h - 34} L ${w - 350},${h - 34} C ${w - 225},${h - 90} ${w - 135},${h - 165} ${w - 34},${h - 280} Z" fill="url(#ribbonBR1)"/>
    <path d="M ${w - 34},${h - 34} L ${w - 250},${h - 34} C ${w - 175},${h - 108} ${w - 115},${h - 168} ${w - 34},${h - 235} Z" fill="url(#ribbonBR2)" opacity="0.72"/>
    <path d="M ${w - 350},${h - 34} C ${w - 225},${h - 90} ${w - 135},${h - 165} ${w - 34},${h - 280}" fill="none" stroke="#C79F3E" stroke-width="3.2"/>
  </g>

  <!-- Double gold border with notched corners -->
  <!-- Outer gold frame (chamfered corners) -->
  <path d="M 72,38 L ${w - 72},38 Q ${w - 68},68 ${w - 38},72 L ${w - 38},${h - 72} Q ${w - 68},${h - 68} ${w - 72},${h - 38} L 72,${h - 38} Q 68,${h - 68} 38,${h - 72} L 38,72 Q 68,68 72,38 Z"
        fill="none" stroke="#C59B38" stroke-width="2.6"/>
  <!-- Inner gold frame -->
  <rect x="46" y="46" width="${w - 92}" height="${h - 92}" fill="none" stroke="#D4B257" stroke-width="1.3"/>

  <!-- Top subtitle flanking lines (y=194) -->
  <line x1="336" y1="194" x2="508" y2="194" stroke="#7A949E" stroke-width="1.5"/>
  <line x1="1176" y1="194" x2="1348" y2="194" stroke="#7A949E" stroke-width="1.5"/>

  <!-- Top gold ornamental flourish (centered at x=842, y=236) -->
  <line x1="562" y1="236" x2="1122" y2="236" stroke="url(#goldFade)" stroke-width="1.8"/>
  <g transform="translate(842, 236)" fill="none" stroke="#C59B38" stroke-width="2" stroke-linecap="round">
    <path d="M -86,0 C -62,0 -52,-14 -34,-14 C -20,-14 -14,-6 -18,2 C -22,9 -33,8 -34,1 C -35,-5 -24,-8 -14,-4 C -6,0 -2,-10 0,-14 C 2,-10 6,0 14,-4 C 24,-8 35,-5 34,1 C 33,8 22,9 18,2 C 14,-6 20,-14 34,-14 C 52,-14 62,0 86,0"/>
    <path d="M -54,0 C -40,12 -22,12 -10,4 C -4,0 0,8 0,12 C 0,8 4,0 10,4 C 22,12 40,12 54,0" opacity="0.85"/>
    <circle cx="0" cy="-16" r="2.6" fill="#C59B38" stroke="none"/>
  </g>

  <!-- Bottom gold ornamental flourish (centered at x=842, y=362) -->
  <line x1="562" y1="362" x2="1122" y2="362" stroke="url(#goldFade)" stroke-width="1.8"/>
  <g transform="translate(842, 362) scale(1, -1)" fill="none" stroke="#C59B38" stroke-width="2" stroke-linecap="round">
    <path d="M -86,0 C -62,0 -52,-14 -34,-14 C -20,-14 -14,-6 -18,2 C -22,9 -33,8 -34,1 C -35,-5 -24,-8 -14,-4 C -6,0 -2,-10 0,-14 C 2,-10 6,0 14,-4 C 24,-8 35,-5 34,1 C 33,8 22,9 18,2 C 14,-6 20,-14 34,-14 C 52,-14 62,0 86,0"/>
    <path d="M -54,0 C -40,12 -22,12 -10,4 C -4,0 0,8 0,12 C 0,8 4,0 10,4 C 22,12 40,12 54,0" opacity="0.85"/>
    <circle cx="0" cy="-16" r="2.6" fill="#C59B38" stroke="none"/>
  </g>

  <!-- Tapered gold divider below Student Name (y=588) -->
  <rect x="330" y="587" width="1024" height="2.4" fill="url(#goldFade)"/>

  <!-- Notched mint course banner plaque (centered, y=674..794) -->
  <path d="M 272,674 L 1412,674 L 1412,704 L 1440,734 L 1412,764 L 1412,794 L 272,794 L 272,764 L 244,734 L 272,704 Z"
        fill="url(#plaqueBg)" stroke="#9BBFBA" stroke-width="2.2"/>
  <path d="M 280,682 L 1404,682 L 1404,707 L 1428,734 L 1404,761 L 1404,786 L 280,786 L 280,761 L 256,734 L 280,707 Z"
        fill="none" stroke="#C5B688" stroke-width="1" opacity="0.7"/>

  <!-- 3-Column metadata vertical gold dividers (y=822..894) -->
  <line x1="686" y1="822" x2="686" y2="894" stroke="#C59B38" stroke-width="2"/>
  <line x1="1008" y1="822" x2="1008" y2="894" stroke="#C59B38" stroke-width="2"/>

  <!-- Footer left: stylized pen signature flourish + signature underline -->
  <g transform="translate(220, 938)" fill="none" stroke="#10253B" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M 18,54 C 12,32 34,8 58,4 C 76,1 80,22 60,34 C 44,44 26,44 22,52 C 38,38 56,30 64,46 C 68,54 78,48 84,38 C 88,32 92,46 98,46 C 104,46 110,32 114,22 C 110,34 112,48 122,46 C 130,44 138,36 146,42 C 154,48 176,40 198,36"/>
    <path d="M 4,64 C 58,56 128,48 186,44" stroke-width="2.2" opacity="0.85"/>
  </g>
  <line x1="176" y1="1014" x2="472" y2="1014" stroke="#8C9BA5" stroke-width="1.8"/>

  <!-- Footer right: vertical gold divider before Certificate ID / Verify -->
  <line x1="916" y1="976" x2="916" y2="1062" stroke="#C59B38" stroke-width="2"/>
</svg>`
}

function getBackgroundPng(): Promise<Buffer> {
  if (!cachedBackgroundPng) {
    cachedBackgroundPng = sharp(Buffer.from(buildBackgroundSvg()))
      .png({ compressionLevel: 6 })
      .toBuffer()
  }
  return cachedBackgroundPng
}

export const formatCertificateDate = (value: string | Date) =>
  new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(
    new Date(value),
  )

const canEncode = (font: PDFFont, text: string) => {
  try {
    font.encodeText(text)
    return true
  } catch {
    return false
  }
}

/** The built-in PDF fonts cover Latin text only. */
export async function isPrintableOnCertificate(text: string): Promise<boolean> {
  const doc = await PDFDocument.create()
  return canEncode(await doc.embedFont(StandardFonts.TimesRoman), text)
}

const printable = (font: PDFFont, text: string) =>
  [...text.replace(/\s+/g, ' ').trim()].filter((ch) => canEncode(font, ch)).join('')

function fitSize(font: PDFFont, text: string, size: number, maxWidth: number) {
  let s = size
  while (s > 6 && font.widthOfTextAtSize(text, s) > maxWidth) s -= 0.5
  return s
}

function wrap(font: PDFFont, text: string, size: number, maxWidth: number): string[] {
  const lines: string[] = []
  for (const word of text.split(' ')) {
    const next = lines.length ? `${lines[lines.length - 1]} ${word}` : word
    if (lines.length && font.widthOfTextAtSize(next, size) <= maxWidth) lines[lines.length - 1] = next
    else lines.push(word)
  }
  return lines
}

function centred(page: PDFPage, text: string, y: number, font: PDFFont, size: number, color: RGB, spacing = 0) {
  const width = font.widthOfTextAtSize(text, size) + spacing * Math.max(0, text.length - 1)
  let x = (WIDTH - width) / 2
  if (!spacing) return page.drawText(text, { x, y, size, font, color })
  for (const ch of text) {
    page.drawText(ch, { x, y, size, font, color })
    x += font.widthOfTextAtSize(ch, size) + spacing
  }
}

function centredAt(page: PDFPage, text: string, cx: number, y: number, font: PDFFont, size: number, color: RGB) {
  const width = font.widthOfTextAtSize(text, size)
  page.drawText(text, { x: cx - width / 2, y, size, font, color })
}

/** QR drawn as vector squares so it stays sharp at any print size. */
function drawQr(page: PDFPage, text: string, x: number, y: number, size: number) {
  const qr = qrcode(0, 'M')
  qr.addData(text)
  qr.make()
  const count = qr.getModuleCount()
  const cell = size / count
  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (qr.isDark(row, col)) {
        page.drawRectangle({ x: x + col * cell, y: y + size - (row + 1) * cell, width: cell, height: cell, color: NAVY })
      }
    }
  }
}

export async function renderCertificatePdf(data: CertificatePdfData): Promise<Buffer> {
  const doc = await PDFDocument.create()
  doc.setTitle(`Certificate of Completion ${data.certificateId}`)
  doc.setAuthor('Wellfind Academic')
  doc.setSubject(`${data.courseName} - ${data.studentName}`)

  const page = doc.addPage([WIDTH, HEIGHT])
  const serifBold = await doc.embedFont(StandardFonts.TimesRomanBold)
  const serifItalic = await doc.embedFont(StandardFonts.TimesRomanItalic)
  const serifBoldItalic = await doc.embedFont(StandardFonts.TimesRomanBoldItalic)
  const sans = await doc.embedFont(StandardFonts.Helvetica)
  const sansBold = await doc.embedFont(StandardFonts.HelveticaBold)

  const bgPng = await doc.embedPng(await getBackgroundPng())
  page.drawImage(bgPng, { x: 0, y: 0, width: WIDTH, height: HEIGHT })

  // Brand Header: WELLFIND ACADEMIC
  const brandLeft = 'WELLFIND '
  const brandRight = 'ACADEMIC'
  const brandSize = 25
  const brandSpacing = 1.2
  const wLeft = serifBold.widthOfTextAtSize(brandLeft, brandSize) + brandSpacing * brandLeft.length
  const wRight = serifBold.widthOfTextAtSize(brandRight, brandSize) + brandSpacing * (brandRight.length - 1)
  let bx = (WIDTH - (wLeft + wRight)) / 2
  for (const ch of brandLeft) {
    page.drawText(ch, { x: bx, y: 525, size: brandSize, font: serifBold, color: NAVY })
    bx += serifBold.widthOfTextAtSize(ch, brandSize) + brandSpacing
  }
  for (const ch of brandRight) {
    page.drawText(ch, { x: bx, y: 525, size: brandSize, font: serifBold, color: TEAL })
    bx += serifBold.widthOfTextAtSize(ch, brandSize) + brandSpacing
  }

  centred(page, 'SKILL & ACADEMIC EXCELLENCE  ·  PATNA', 495, sans, 9.5, SLATE, 1.8)

  // Title
  centred(page, 'CERTIFICATE OF COMPLETION', 432, serifBold, 27, NAVY, 1.6)

  // Recipient
  centred(page, 'This is proudly presented to', 382, serifItalic, 14, SLATE)
  const name = printable(serifBoldItalic, data.studentName)
  const nameSize = fitSize(serifBoldItalic, name, 42, 600)
  centred(page, name, 325, serifBoldItalic, nameSize, NAVY)

  // Course Banner
  centred(page, 'for successfully completing the skill program', 274, serifItalic, 13.5, SLATE)
  const course = printable(serifBold, data.courseName)
  let courseSize = 17.5
  let lines = wrap(serifBold, course, courseSize, 520)
  while (lines.length > 2 && courseSize > 11) lines = wrap(serifBold, course, (courseSize -= 0.5), 520)
  const lineGap = courseSize + 4
  const plaqueCenterY = 228
  const startY = lines.length === 1 ? plaqueCenterY - courseSize * 0.32 : plaqueCenterY + lineGap * 0.5 - courseSize * 0.35
  lines.forEach((line, i) =>
    centred(page, line, startY - i * lineGap, serifBold, fitSize(serifBold, line, courseSize, 520), NAVY),
  )

  // 3-Column Metadata Strip (centers: 256, 423, 590)
  const metaLabelY = 170
  const metaValY = 152
  centredAt(page, 'Completed On', 256, metaLabelY, serifItalic, 10.5, SLATE)
  centredAt(page, formatCertificateDate(data.completionDate), 256, metaValY, serifBold, 11.5, NAVY)

  centredAt(page, 'Issued On', 423, metaLabelY, serifItalic, 10.5, SLATE)
  centredAt(page, formatCertificateDate(data.issueDate), 423, metaValY, serifBold, 11.5, NAVY)

  centredAt(page, 'Assessment', 590, metaLabelY, serifItalic, 10.5, SLATE)
  centredAt(page, 'Evaluated', 590, metaValY, serifBold, 11.5, NAVY)

  // Signatory (bottom-left, centered around x=162)
  const signName = printable(serifBold, data.signatoryName)
  const signRole = printable(serifItalic, data.signatoryDesignation)
  centredAt(page, signName, 162, 72, serifBold, fitSize(serifBold, signName, 13, 160), NAVY)
  centredAt(page, signRole, 162, 55, serifItalic, fitSize(serifItalic, signRole, 10.5, 160), SLATE)

  // Certificate ID & Verify URL (bottom-right, to the left of QR)
  const idLabel = 'Certificate ID: '
  const idValue = data.certificateId
  const idLabelW = serifItalic.widthOfTextAtSize(idLabel, 10)
  const idValW = sansBold.widthOfTextAtSize(idValue, 10)
  const idX = 567 - (idLabelW + idValW) / 2
  page.drawText(idLabel, { x: idX, y: 92, size: 10, font: serifItalic, color: SLATE })
  page.drawText(idValue, { x: idX + idLabelW, y: 92, size: 10, font: sansBold, color: NAVY })

  const shortUrl = printable(serifItalic, data.verificationUrl.replace(/^https?:\/\//, ''))
  const verifyText = `Verify at: ${shortUrl}`
  const verifySize = fitSize(serifItalic, verifyText, 9.5, 200)
  centredAt(page, verifyText, 567, 74, serifItalic, verifySize, SLATE)

  // QR (bottom-right, clear of corner ribbon)
  drawQr(page, data.verificationUrl, 676, 58, 58)

  // Subtle legal footer
  centred(
    page,
    'A course completion certificate issued by Wellfind Academic. Not a government-recognised qualification.',
    26,
    sans,
    7,
    MUTED,
  )

  return Buffer.from(await doc.save())
}
