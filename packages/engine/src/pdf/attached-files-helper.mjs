// @ts-check

// Opens, redraws and joins the PDF files that people attach, in a process of its own.
// `attached-files.ts` starts it for one task, and stops it when it takes too long or too
// much memory. So nothing here counts what a file makes the library do.
//
// It is run as it stands, also in the built app, which copies it and bundles nothing into
// it. So it is JavaScript, and needs one file beside it: the library in one piece, which
// the app's next.config.mjs deploys with each route that attaches files.

import { createRequire } from "node:module"
import { deflateSync } from "node:zlib"

/** @type {typeof import("pdf-lib")} */
const library = createRequire(import.meta.url)("pdf-lib/dist/pdf-lib.min.js")

const {
  PDFArray,
  PDFName,
  PDFObjectCopier,
  PDFRawStream,
  concatTransformationMatrix,
  decodePDFRawStream,
  drawObject,
} = library

/**
 * @typedef {import("pdf-lib").PDFDocument} PDFDocument
 * @typedef {import("pdf-lib").PDFEmbeddedPage} PDFEmbeddedPage
 * @typedef {import("pdf-lib").PDFPage} PDFPage
 * @typedef {import("pdf-lib").PDFRef} PDFRef
 * @typedef {import("pdf-lib").PDFObject} PDFObject
 * @typedef {{ width: number, height: number }} PageSize
 */

// More pages than any drawing pack has.
const MOST_PAGES = 1000

// The longest side of a page, in points: what the PDF standard allows, some five metres.
const LONGEST_SIDE = 14_400

/**
 * The part of a page that a reader shows.
 *
 * @param {PDFPage} page
 */
function shownBox(page) {
  const media = page.getMediaBox()
  const crop = page.getCropBox()

  const box = {
    left: Math.max(media.x, crop.x),
    bottom: Math.max(media.y, crop.y),
    right: Math.min(media.x + media.width, crop.x + crop.width),
    top: Math.min(media.y + media.height, crop.y + crop.height),
  }

  const sides = [box.right - box.left, box.top - box.bottom]

  if (!sides.every((side) => side >= 1 && side <= LONGEST_SIDE)) {
    throw new Error("A page has no size, or is too large")
  }

  return box
}

/**
 * How a page is put on one of its own, for each way it can be turned, so it stands as a
 * reader shows it: the size of that page, and the matrix that moves the drawing.
 *
 * @param {number} turn
 * @param {PageSize} size
 * @returns {{ size: PageSize, matrix: [number, number, number, number, number, number] }}
 */
function placed(turn, { width, height }) {
  const upright = { width, height }
  const onItsSide = { width: height, height: width }

  switch (turn) {
    case 90:
      return { size: onItsSide, matrix: [0, -1, 1, 0, 0, width] }
    case 180:
      return { size: upright, matrix: [-1, 0, 0, -1, width, height] }
    case 270:
      return { size: onItsSide, matrix: [0, 1, -1, 0, height, 0] }
    default:
      return { size: upright, matrix: [1, 0, 0, 1, 0, 0] }
  }
}

/** @param {Uint8Array} bytes */
const open = (bytes) =>
  library.PDFDocument.load(bytes, {
    updateMetadata: false,
    // Nobody else waits for this process.
    parseSpeed: Number.POSITIVE_INFINITY,
  })

const NEW_LINE = Buffer.from("\n")

/**
 * What is written on a page: its bytes, and how they are packed. In one piece, as nearly
 * always, it stays packed as it is. The library would pack it again, which takes half a
 * minute for a large drawing.
 *
 * @param {PDFPage} page
 */
function writtenOn(page) {
  const contents = page.node.Contents()

  const named =
    contents instanceof PDFArray
      ? Array.from({ length: contents.size() }, (_, at) => contents.lookup(at))
      : [contents]

  const streams = named.map((stream) => {
    if (!(stream instanceof PDFRawStream)) {
      throw new TypeError("What a page says is no stream")
    }

    return stream
  })

  const [only] = streams

  if (only && streams.length === 1) {
    return {
      bytes: only.contents,
      filter: only.dict.lookup(PDFName.of("Filter")),
      parameters: only.dict.lookup(PDFName.of("DecodeParms")),
    }
  }

  const pieces = streams.flatMap((stream) => [
    decodePDFRawStream(stream).decode(),
    NEW_LINE,
  ])

  return {
    bytes: new Uint8Array(deflateSync(Buffer.concat(pieces))),
    filter: PDFName.of("FlateDecode"),
  }
}

/**
 * The pages of a file alone, redrawn without the links, scripts and forms it came with:
 * only what is written on a page, and the pictures and fonts it draws with, are taken
 * over. One that is damaged, locked or no PDF at all throws.
 *
 * @param {Uint8Array} bytes
 */
async function redrawn(bytes) {
  const source = await open(bytes)
  const from = source.getPages()

  if (from.length === 0 || from.length > MOST_PAGES) {
    throw new Error("It has no pages, or too many")
  }

  const drawn = await library.PDFDocument.create({ updateMetadata: false })
  const { context } = drawn

  // One for all pages, so what they share is there once.
  const copier = PDFObjectCopier.for(source.context, context)

  // What the pages draw with, by its place in the new file.
  /** @type {Map<PDFObject, PDFRef>} */
  const shared = new Map()

  /** @type {PageSize[]} */
  const pages = []

  for (const page of from) {
    const box = shownBox(page)

    const { size, matrix } = placed(
      ((page.getRotation().angle % 360) + 360) % 360,
      { width: box.right - box.left, height: box.top - box.bottom }
    )

    const added = drawn.addPage([size.width, size.height])

    pages.push(size)

    // An empty page has nothing to draw.
    if (!page.node.get(PDFName.of("Contents"))) {
      continue
    }

    const { bytes: written, filter, parameters } = writtenOn(page)
    const uses = copier.copy(page.node.Resources() ?? source.context.obj({}))
    const place = shared.get(uses) ?? context.register(uses)

    shared.set(uses, place)

    const form = context.stream(written, {
      Type: "XObject",
      Subtype: "Form",
      FormType: 1,
      BBox: [box.left, box.bottom, box.right, box.top],
      Matrix: [1, 0, 0, 1, -box.left, -box.bottom],
      Resources: place,
    })

    if (filter) {
      form.dict.set(PDFName.of("Filter"), copier.copy(filter))
    }

    if (parameters) {
      form.dict.set(PDFName.of("DecodeParms"), copier.copy(parameters))
    }

    const name = added.node.newXObject("Page", context.register(form))

    added.pushOperators(concatTransformationMatrix(...matrix), drawObject(name))
  }

  return { pages, bytes: await drawn.save() }
}

/**
 * The document with the files after it. The sheets together have a page for each of
 * theirs, in their order: the page before each file, and for each page of a file what
 * goes over it. A file that is not attached has no bytes.
 *
 * @param {Uint8Array[]} documents
 * @param {Uint8Array[]} sheets
 * @param {Uint8Array[]} files
 */
async function joined([document], sheets, files) {
  if (!document) {
    throw new Error("There is no document")
  }

  const whole = await open(document)

  /** @type {(PDFDocument | undefined)[]} */
  const opened = []

  // Which of the sheets stand by themselves, by their place among all of them.
  /** @type {Set<number>} */
  const own = new Set()
  let count = 0

  for (const bytes of files) {
    const file = bytes.length === 0 ? undefined : await open(bytes)

    opened.push(file)
    own.add(count)
    count += 1 + (file?.getPageCount() ?? 0)
  }

  /** @type {PDFPage[]} */
  const before = []

  /** @type {PDFEmbeddedPage[]} */
  const covers = []
  let first = 0

  for (const bytes of sheets) {
    const sheet = await open(bytes)
    const from = first
    const places = sheet.getPageIndices()

    // Each kind in one go, so its pages share their fonts.
    before.push(
      ...(await whole.copyPages(
        sheet,
        places.filter((at) => own.has(from + at))
      ))
    )
    covers.push(
      ...(await whole.embedPages(
        places
          .filter((at) => !own.has(from + at))
          .map((at) => sheet.getPage(at))
      ))
    )
    first += places.length
  }

  if (first !== count) {
    throw new Error("There is not one sheet for each page")
  }

  let covered = 0

  for (const [index, file] of opened.entries()) {
    whole.addPage(before[index])

    const pages = file ? await whole.copyPages(file, file.getPageIndices()) : []

    for (const page of pages) {
      const cover = covers[covered]

      if (!cover) {
        throw new Error("A page has nothing to go over it")
      }

      whole.addPage(page).drawPage(cover)
      covered += 1
    }
  }

  return whole.save()
}

// It is given a line that says how long each part is, in groups, and then the parts. It
// answers with a line that says the size of each page, and then the PDF.
async function run() {
  /** @type {Buffer[]} */
  const chunks = []

  for await (const chunk of process.stdin) {
    chunks.push(chunk)
  }

  const given = Buffer.concat(chunks)

  // Held once from here on.
  chunks.length = 0

  let at = given.indexOf("\n") + 1

  /** @type {number[][]} */
  const lengths = JSON.parse(given.toString("utf8", 0, at))

  const [first = [], sheets = [], files = []] = lengths.map((group) =>
    group.map((length) => {
      at += length

      return given.subarray(at - length, at)
    })
  )

  const { bytes, pages } =
    process.argv[2] === "join"
      ? { bytes: await joined(first, sheets, files), pages: [] }
      : await redrawn(first[0] ?? given)

  process.stdout.write(`${JSON.stringify(pages)}\n`)
  process.stdout.write(bytes)
}

await run()
