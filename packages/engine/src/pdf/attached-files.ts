import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFStream,
  degrees,
  type PDFPage,
  type PDFRef,
} from "pdf-lib"

import {
  loadLimited,
  newBudget,
  newTotals,
  unpackLimit,
  type Totals,
} from "./limited-pdf"

// A PDF file to join after a document: its pages alone, redrawn without the links,
// scripts and forms it came with.
export type OpenedFile = {
  pages: PageSize[]
  drawn: PDFDocument
}

export type PageSize = { width: number; height: number }

// The most that what is written on all pages may be before it is redrawn, in bytes,
// counted for every page that shows it. The library unpacks it for each page, so this
// is the work a file may ask for: some seconds. A drawing pack of the largest size an
// app attaches stays under it.
const MOST_WRITTEN = 250 * 1024 * 1024

// And on one page, as all of a page is in memory at once.
const MOST_ON_A_PAGE = 50 * 1024 * 1024

// The most pieces that what is written on one page, and on all pages, may be named in.
// A page has a few. One that is empty counts for nothing above, and can be named a
// million times.
const MOST_PIECES_ON_A_PAGE = 1000

const MOST_PIECES = 20_000

// The most that what is written on the pages may take once they are redrawn, in bytes:
// twice the largest file an app attaches. Each page is then written out for itself, so a
// small file whose pages all share what is on them would grow with each.
const MOST_DRAWN = 50 * 1024 * 1024

// All a page needs to be drawn. What else it names, such as its links and what runs when
// it is opened, stays behind.
const DRAWS = new Set([
  "Type",
  "Parent",
  "Resources",
  "Contents",
  "MediaBox",
  "CropBox",
  "Rotate",
])

type Box = { left: number; bottom: number; right: number; top: number }

// The part of a page that a reader shows.
function shownBox(page: PDFPage): Box {
  const media = page.getMediaBox()
  const crop = page.getCropBox()

  const box = {
    left: Math.max(media.x, crop.x),
    bottom: Math.max(media.y, crop.y),
    right: Math.min(media.x + media.width, crop.x + crop.width),
    top: Math.min(media.y + media.height, crop.y + crop.height),
  }

  if (!(box.right - box.left >= 1 && box.top - box.bottom >= 1)) {
    throw new Error("A page has no size")
  }

  return box
}

// Where a page is put, for each way it can be turned, so it stands as a reader shows it.
const placed = (turn: number, { width, height }: PageSize) => {
  switch (turn) {
    case 90:
      return { size: [height, width], x: 0, y: width, rotate: degrees(-90) }
    case 180:
      return {
        size: [width, height],
        x: width,
        y: height,
        rotate: degrees(180),
      }
    case 270:
      return { size: [height, width], x: height, y: 0, rotate: degrees(90) }
    default:
      return { size: [width, height], x: 0, y: 0, rotate: degrees(0) }
  }
}

// Reads a PDF file, or gives nothing for one that is damaged, locked, no PDF at all, or
// more than its own limits or what is left for the download allow. All files of one
// download are given the same `totals`.
export async function openFile(
  bytes: Buffer,
  totals: Totals = newTotals()
): Promise<OpenedFile | undefined> {
  const budget = newBudget(totals, {
    written: MOST_WRITTEN,
    pieces: MOST_PIECES,
    drawn: MOST_DRAWN,
  })

  try {
    const source = await loadLimited(bytes, budget)
    const from = source.getPages()

    const drawn = await PDFDocument.create({ updateMetadata: false })

    const plans = from.map((page) => {
      const box = shownBox(page)

      const place = placed(((page.getRotation().angle % 360) + 360) % 360, {
        width: box.right - box.left,
        height: box.top - box.bottom,
      })

      for (const key of page.node.keys()) {
        if (!DRAWS.has(key.decodeText())) {
          page.node.delete(key)
        }
      }

      return { page, box, place }
    })

    // An empty page has nothing to draw.
    const written = plans.filter(({ page }) =>
      page.node.get(PDFName.of("Contents"))
    )

    const count = unpackLimit(budget.written)

    for (const { page } of written) {
      const contents = page.node.Contents()
      const named = contents instanceof PDFArray ? contents.size() : 1

      // Before any of them is looked at, or unpacked by the library, which has no limit.
      if (named > MOST_PIECES_ON_A_PAGE) {
        throw new Error("A page is in too many pieces")
      }

      budget.pieces.take(named)

      const streams =
        contents instanceof PDFArray
          ? Array.from({ length: named }, (_, index) => contents.lookup(index))
          : [contents]

      const onPage = streams.reduce((total, each) => total + count(each), 0)

      if (onPage > MOST_ON_A_PAGE) {
        throw new Error("A page says too much")
      }
    }

    // In one go, so the pictures and fonts that pages share are there once.
    const embedded = await drawn.embedPages(
      written.map(({ page }) => page),
      written.map(({ box }) => box)
    )

    // What the pages draw with, such as their pictures and fonts, by its place in the
    // new file. The library writes it into every page, also when all share one.
    const shared = new Map<PDFDict, PDFRef>()
    const resources = PDFName.of("Resources")

    // Reads each page now, so a damaged one is found here, and stops at one too many.
    for (const each of embedded) {
      await each.embed()

      const form = drawn.context.lookup(each.ref, PDFStream)
      const uses = form.dict.get(resources)

      if (uses instanceof PDFDict) {
        const place = shared.get(uses) ?? drawn.context.register(uses)

        shared.set(uses, place)
        form.dict.set(resources, place)
      }

      budget.drawn.take(form.getContentsSize())

      // Lets the server answer somebody else between two pages.
      await new Promise((resolve) => {
        setImmediate(resolve)
      })
    }

    const drawnOf = new Map(
      written.map((plan, index) => [plan, embedded[index]!])
    )

    const pages = plans.map((plan): PageSize => {
      const {
        size: [width = 0, height = 0],
        ...at
      } = plan.place

      const added = drawn.addPage([width, height])
      const drawing = drawnOf.get(plan)

      if (drawing) {
        added.drawPage(drawing, at)
      }

      return { width, height }
    })

    return { pages, drawn }
  } catch (error) {
    console.error("A file could not be attached", error)

    budget.refused()

    return undefined
  }
}

// The document with the files after it. `sheets` has a page for each of theirs, in their
// order: the page before each file, and for each page of a file what goes over it.
export async function joined(
  document: Buffer,
  sheets: Buffer,
  files: readonly (OpenedFile | undefined)[]
): Promise<Buffer> {
  const whole = await PDFDocument.load(document, { updateMetadata: false })
  const over = await PDFDocument.load(sheets, { updateMetadata: false })
  const own: number[] = []
  const covers: number[] = []

  for (const file of files) {
    own.push(own.length + covers.length)

    const next = own.length + covers.length

    covers.push(...(file?.pages ?? []).map((_page, at) => next + at))
  }

  // Each kind in one go, so its pages share their fonts.
  const before = await whole.copyPages(over, own)

  const drawnOver = await whole.embedPages(
    covers.map((index) => over.getPage(index))
  )

  let covered = 0

  for (const [index, file] of files.entries()) {
    whole.addPage(before[index])

    const pages = file
      ? await whole.copyPages(file.drawn, file.drawn.getPageIndices())
      : []

    for (const page of pages) {
      whole.addPage(page).drawPage(drawnOver[covered]!)
      covered += 1
    }
  }

  return Buffer.from(await whole.save())
}
