import { PDFDocument, PDFName, PDFStream, degrees, type PDFPage } from "pdf-lib"

// A PDF file to join after a document: its pages alone, redrawn without the links,
// scripts and forms it came with.
export type OpenedFile = {
  pages: PageSize[]
  drawn: PDFDocument
}

export type PageSize = { width: number; height: number }

// More pages than any drawing pack has. A small file can name one page so many times
// that the server is busy with it for hours.
const MOST_PAGES = 1000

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

// Reads a PDF file, or gives nothing for one that is damaged, locked or no PDF at all.
export async function openFile(bytes: Buffer): Promise<OpenedFile | undefined> {
  try {
    // One that asks for a password throws.
    const source = await PDFDocument.load(bytes, { updateMetadata: false })
    const from = source.getPages()

    if (from.length === 0 || from.length > MOST_PAGES) {
      return undefined
    }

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

    // In one go, so the pictures and fonts that pages share are there once.
    const embedded = await drawn.embedPages(
      written.map(({ page }) => page),
      written.map(({ box }) => box)
    )

    let size = 0

    // Reads each page now, so a damaged one is found here, and stops at one too many.
    for (const each of embedded) {
      await each.embed()
      size += drawn.context.lookup(each.ref, PDFStream).getContentsSize()

      if (size > MOST_DRAWN) {
        throw new Error("Its pages take too much room")
      }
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
