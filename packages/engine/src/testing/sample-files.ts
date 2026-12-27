import { randomBytes } from "node:crypto"
import { crc32, deflateSync } from "node:zlib"
import {
  PDFDocument,
  PDFName,
  PDFString,
  StandardFonts,
  degrees,
} from "pdf-lib"

// Files for the tests of a PDF: pictures, and PDF files to attach.

export const A4: [number, number] = [595.28, 841.89]

export const A3_LANDSCAPE: [number, number] = [1190.55, 841.89]

function chunk(type: string, content: Buffer) {
  const named = Buffer.concat([Buffer.from(type, "latin1"), content])
  const size = Buffer.alloc(4)
  const check = Buffer.alloc(4)

  size.writeUInt32BE(content.length)
  check.writeUInt32BE(crc32(named))

  return Buffer.concat([size, named, check])
}

// A grey picture of this size.
export function samplePng(width: number, height: number) {
  const header = Buffer.alloc(13)

  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.set([8, 2], 8)

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.alloc(height * (1 + width * 3), 0xbb))),
    chunk("IEND", Buffer.alloc(0)),
  ])
}

type SamplePage = {
  text: string
  size?: [number, number]
  // As a scanner turns a page, by a note to the reader.
  turn?: number
}

// A PDF with these pages, a link on each and a script that runs when it is opened.
export async function samplePdf(pages: readonly SamplePage[]): Promise<Buffer> {
  const pdf = await PDFDocument.create()
  const font = await pdf.embedFont(StandardFonts.Helvetica)

  pdf.addJavaScript("hello", "app.alert('hello')")

  for (const { text, size = A4, turn = 0 } of pages) {
    const page = pdf.addPage(size)

    page.drawText(text, { x: 40, y: size[1] - 60, size: 14, font })
    page.setRotation(degrees(turn))

    page.node.set(
      PDFName.of("Annots"),
      pdf.context.obj([
        {
          Type: "Annot",
          Subtype: "Link",
          Rect: [0, 0, 100, 100],
          A: { S: "URI", URI: PDFString.of("https://elsewhere.example") },
        },
      ])
    )
  }

  return Buffer.from(await pdf.save({ useObjectStreams: false }))
}

// A PDF of so many pages that all draw one picture, or all have one text of so many
// bytes, neither of which can be made smaller.
export async function sharingPdf(
  pages: number,
  shared: "picture" | "contents",
  size: number
): Promise<Buffer> {
  const pdf = await PDFDocument.create()
  const { context } = pdf
  const noise = randomBytes(size)

  const picture = context.register(
    context.stream(noise, {
      Type: "XObject",
      Subtype: "Image",
      Width: size,
      Height: 1,
      ColorSpace: "DeviceGray",
      BitsPerComponent: 8,
    })
  )

  const contents = context.register(
    context.stream(
      shared === "picture" ? "q 200 0 0 200 40 40 cm /Logo Do Q" : noise
    )
  )

  for (let count = 0; count < pages; count += 1) {
    const { node } = pdf.addPage(A4)

    node.set(PDFName.of("Contents"), contents)

    if (shared === "picture") {
      node.setXObject(PDFName.of("Logo"), picture)
    }
  }

  return Buffer.from(await pdf.save())
}

// A PDF whose pages all name one stream so many times: so many bytes of drawing
// commands that do nothing, which pack to almost nothing.
export async function repeatingPdf({
  pages,
  times,
  size,
}: {
  pages: number
  times: number
  size: number
}): Promise<Buffer> {
  const pdf = await PDFDocument.create()
  const { context } = pdf
  const stream = context.register(context.flateStream("q Q\n".repeat(size / 4)))
  const contents = context.obj(Array.from({ length: times }, () => stream))

  for (let count = 0; count < pages; count += 1) {
    pdf.addPage(A4).node.set(PDFName.of("Contents"), contents)
  }

  return Buffer.from(await pdf.save())
}

// A PDF with one page, and a stream of objects that unpacks to so many bytes.
export async function objectStreamPdf(size: number): Promise<Buffer> {
  const pdf = await samplePdf([{ text: "Stands" }])
  const packed = deflateSync(Buffer.from(`900 0 ${" ".repeat(size)}null`))
  const first = pdf.indexOf("\n1 0 obj") + 1

  return Buffer.concat([
    pdf.subarray(0, first),
    Buffer.from(
      `901 0 obj\n<< /Type /ObjStm /N 1 /First 6 /Filter /FlateDecode /Length ${packed.length} >>\nstream\n`
    ),
    packed,
    Buffer.from("\nendstream\nendobj\n"),
    pdf.subarray(first),
  ])
}

// A PDF whose pages are named again at each of so many levels: two to the power of
// `levels` pages, in a file of a few lines.
export async function doublingPdf(levels: number): Promise<Buffer> {
  const pdf = await PDFDocument.create()
  const { context } = pdf

  let node = context.register(
    context.obj({ Type: "Page", MediaBox: [0, 0, ...A4] })
  )

  for (let level = 0; level < levels; level += 1) {
    node = context.register(
      context.obj({ Type: "Pages", Kids: [node, node], Count: 2 })
    )
  }

  pdf.catalog.set(PDFName.of("Pages"), node)

  // Not counted here, as that is what never ends.
  return Buffer.from(
    await pdf.save({ addDefaultPage: false, useObjectStreams: false })
  )
}

// A PDF with a note that it is locked with a password, as a reader finds it.
export async function lockedPdf(): Promise<Buffer> {
  const pdf = await PDFDocument.load(await samplePdf([{ text: "Secret" }]))

  pdf.context.trailerInfo.Encrypt = pdf.context.register(
    pdf.context.obj({ Filter: "Standard", V: 1, R: 2, P: -4 })
  )

  return Buffer.from(await pdf.save({ useObjectStreams: false }))
}
