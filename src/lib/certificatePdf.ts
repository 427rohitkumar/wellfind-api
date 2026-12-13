import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from 'pdf-lib'
import qrcode from 'qrcode-generator'
import { CERTIFICATE_LOGO_PNG_BASE64 } from '@/lib/certificateLogo'

/** One-page A4 landscape certificate: white background, brand navy and teal, no decorative artwork. */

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
const NAVY = rgb(0x10 / 255, 0x1d / 255, 0x36 / 255)
const TEAL = rgb(0x35 / 255, 0xd0 / 255, 0xba / 255)
const GREY = rgb(0x53 / 255, 0x64 / 255, 0x7d / 255)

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
  const sans = await doc.embedFont(StandardFonts.Helvetica)
  const sansBold = await doc.embedFont(StandardFonts.HelveticaBold)

  page.drawRectangle({ x: 0, y: 0, width: WIDTH, height: HEIGHT, color: rgb(1, 1, 1) })
  page.drawRectangle({ x: 24, y: 24, width: WIDTH - 48, height: HEIGHT - 48, borderColor: NAVY, borderWidth: 1.6 })
  page.drawRectangle({ x: 32, y: 32, width: WIDTH - 64, height: HEIGHT - 64, borderColor: TEAL, borderWidth: 0.7 })

  const logo = await doc.embedPng(Buffer.from(CERTIFICATE_LOGO_PNG_BASE64, 'base64'))
  const logoWidth = 180
  const logoHeight = (logo.height / logo.width) * logoWidth
  page.drawImage(logo, { x: (WIDTH - logoWidth) / 2, y: 494, width: logoWidth, height: logoHeight })
  centred(page, 'WELLFIND ACADEMIC', 476, sansBold, 9, GREY, 3)

  centred(page, 'CERTIFICATE OF COMPLETION', 426, serifBold, 30, NAVY, 2)
  page.drawRectangle({ x: WIDTH / 2 - 36, y: 410, width: 72, height: 2.4, color: TEAL })
  centred(page, 'This is to certify that', 376, serifItalic, 15, GREY)

  const name = printable(serifBold, data.studentName)
  centred(page, name, 328, serifBold, fitSize(serifBold, name, 36, 640), NAVY)
  page.drawLine({ start: { x: 200, y: 312 }, end: { x: WIDTH - 200, y: 312 }, thickness: 0.6, color: TEAL })

  centred(page, 'has successfully completed the course', 286, serifItalic, 15, GREY)
  const course = printable(serifBold, data.courseName)
  let courseSize = 22
  let lines = wrap(serifBold, course, courseSize, 620)
  while (lines.length > 2 && courseSize > 12) lines = wrap(serifBold, course, (courseSize -= 1), 620)
  lines.forEach((line, i) => centred(page, line, 254 - i * (courseSize + 5), serifBold, fitSize(serifBold, line, courseSize, 620), NAVY))

  centred(page, `Completed on ${formatCertificateDate(data.completionDate)}`, 194, sans, 11, GREY)

  // Signatory (left)
  const signName = printable(serifBold, data.signatoryName)
  const signRole = printable(sans, data.signatoryDesignation)
  page.drawLine({ start: { x: 80, y: 130 }, end: { x: 270, y: 130 }, thickness: 0.8, color: NAVY })
  page.drawText(signName, { x: 80, y: 114, size: fitSize(serifBold, signName, 13, 190), font: serifBold, color: NAVY })
  page.drawText(signRole, { x: 80, y: 100, size: fitSize(sans, signRole, 10, 190), font: sans, color: GREY })
  page.drawText('Wellfind Academic', { x: 80, y: 86, size: 10, font: sans, color: GREY })

  // Issue date and certificate ID (centre)
  centred(page, 'DATE OF ISSUE', 128, sansBold, 8, GREY, 1)
  centred(page, formatCertificateDate(data.issueDate), 114, sans, 11, NAVY)
  centred(page, 'CERTIFICATE ID', 98, sansBold, 8, GREY, 1)
  centred(page, data.certificateId, 84, sansBold, 11, NAVY)

  // QR (right)
  drawQr(page, data.verificationUrl, WIDTH - 80 - 82, 90, 82)
  const scan = 'Scan to verify'
  page.drawText(scan, { x: WIDTH - 80 - 41 - sans.widthOfTextAtSize(scan, 8) / 2, y: 78, size: 8, font: sans, color: GREY })

  centred(page, `Verify at ${data.verificationUrl}`, 56, sans, 8, GREY)
  centred(
    page,
    'A course completion certificate issued by Wellfind Academic. It is not a government-recognised qualification.',
    43,
    sans,
    7.5,
    GREY,
  )

  return Buffer.from(await doc.save())
}
