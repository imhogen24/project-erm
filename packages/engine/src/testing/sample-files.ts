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

// A PDF with one page, and before its first object one more, as somebody writes it
// into the file by hand.
async function withObject(object: string, stream: Buffer): Promise<Buffer> {
  const pdf = await samplePdf([{ text: "Stands" }])
  const first = pdf.indexOf("\n1 0 obj") + 1

  return Buffer.concat([
    pdf.subarray(0, first),
    Buffer.from(`901 0 obj\n${object}\nstream\n`),
    stream,
    Buffer.from("\nendstream\nendobj\n"),
    pdf.subarray(first),
  ])
}

// With a stream of objects that holds this text, packed, as so many objects. `first` is
// where the objects start in it.
function withObjects(text: string, count = 1, first = 6) {
  const packed = deflateSync(Buffer.from(text))

  return withObject(
    `<< /Type /ObjStm /N ${count} /First ${first} /Filter /FlateDecode /Length ${packed.length} >>`,
    packed
  )
}

// With a stream of objects that unpacks to so many bytes.
export const objectStreamPdf = (size: number) =>
  withObjects(`900 0 ${" ".repeat(size)}null`)

// With a stream of objects that holds one list of so many empty dictionaries.
export const manyObjectsPdf = (dictionaries: number) =>
  withObjects(`900 0 [${"<<>>".repeat(dictionaries)}]`)

// With a stream of objects that names one list of a thousand numbers as so many objects.
export function sameObjectsPdf(times: number) {
  const places = Array.from({ length: times }, (_, at) => `${900 + at} 0`).join(
    " "
  )

  return withObjects(
    `${places} [${"0 ".repeat(1000)}]`,
    times,
    places.length + 1
  )
}

// With a stream of objects that names one place as so many objects, before so many
// blanks: each object is read from that place, through all the blanks.
export function samePlacePdf(times: number, blanks: number) {
  const places = "900 0 ".repeat(times)

  return withObjects(`${places}${" ".repeat(blanks)}null`, times, places.length)
}

// A PDF with one page, and after its first object this text, which is no object.
export async function textAfterPdf(text: string): Promise<Buffer> {
  const pdf = await samplePdf([{ text: "Stands" }])
  const end = "endobj\n"
  const after = pdf.indexOf(end) + end.length

  return Buffer.concat([
    pdf.subarray(0, after),
    Buffer.from(text),
    pdf.subarray(after),
  ])
}

// With one object that is a list of so many numbers, not packed.
export const manyNumbersPdf = (numbers: number) =>
  withObject(
    `[${"0 ".repeat(numbers)}]\nendobj\n902 0 obj\n<< /Length 1 >>`,
    Buffer.from(" ")
  )

// With a table of its objects that says this of itself, such as "/Size 9 /W [1 2 1]",
// and holds four bytes.
export const tablePdf = (says: string) =>
  withObject(`<< /Type /XRef ${says} /Length 4 >>`, Buffer.alloc(4))

// A PDF whose pages all draw with the same pictures and fonts: a dictionary of so many
// bytes, about.
export async function sharedResourcesPdf(
  pages: number,
  size: number
): Promise<Buffer> {
  const pdf = await PDFDocument.create()
  const { context } = pdf
  const contents = context.register(context.stream("q Q"))

  const resources = context.register(
    context.obj({
      ExtGState: Object.fromEntries(
        Array.from({ length: size / 50 }, (_, at) => [
          `State${at}`,
          { LW: 1, CA: 1, ca: 1, LC: 0, LJ: 0, ML: 10 },
        ])
      ),
    })
  )

  for (let count = 0; count < pages; count += 1) {
    const { node } = pdf.addPage(A4)

    node.set(PDFName.of("Contents"), contents)
    node.set(PDFName.of("Resources"), resources)
  }

  return Buffer.from(await pdf.save())
}

// A PDF, written by hand, whose pages all say what one list names: an empty stream, so
// many times.
export function emptyPiecesPdf(pages: number, times: number): Buffer {
  const page = (at: number) =>
    `${10 + at} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R >>\nendobj\n`

  const kids = Array.from({ length: pages }, (_, at) => `${10 + at} 0 R`)

  return Buffer.from(
    [
      "%PDF-1.7\n",
      "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
      `2 0 obj\n<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${pages} >>\nendobj\n`,
      `4 0 obj\n[${"5 0 R ".repeat(times)}]\nendobj\n`,
      "5 0 obj\n<< /Length 0 >>\nstream\n\nendstream\nendobj\n",
      ...Array.from({ length: pages }, (_, at) => page(at)),
      "trailer\n<< /Root 1 0 R >>\n%%EOF\n",
    ].join("")
  )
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
