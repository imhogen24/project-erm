import { constants, inflateSync } from "node:zlib"

import {
  PDFArray,
  PDFDocument,
  PDFName,
  PDFPageTree,
  PDFParser,
  PDFRawStream,
  ParseSpeeds,
  type PDFObject,
} from "pdf-lib"

// Reading a PDF file that somebody uploaded, with a limit on all that a small file can
// make large: what is packed in it, and how often it names its own pages. Without one, a
// file of a few kilobytes fills the server's memory or keeps it busy for minutes.

const FLATE = PDFName.of("FlateDecode")

const TYPE = PDFName.of("Type")

const HOLDS_OBJECTS = new Set([PDFName.of("ObjStm"), PDFName.of("XRef")])

// How many bytes a stream holds once it is unpacked. It is unpacked here by a tool that
// stops at `most`, before the library does so without a limit. A stream packed any other
// way than the usual one cannot be limited, and is refused.
function unpackedSize({ dict, contents }: PDFRawStream, most: number) {
  const filter = dict.lookup(PDFName.of("Filter"))

  const steps =
    filter instanceof PDFArray
      ? Array.from({ length: filter.size() }, (_, index) =>
          filter.lookup(index)
        )
      : [filter].filter((each) => each !== undefined)

  let bytes: Uint8Array = contents

  for (const step of steps) {
    if (step !== FLATE) {
      throw new Error(`A stream is packed as ${String(step)}`)
    }

    // Throws at a byte over `most`. One that is cut short gives what it has, as the
    // library reads it too.
    bytes = inflateSync(bytes, {
      maxOutputLength: most,
      finishFlush: constants.Z_SYNC_FLUSH,
    })
  }

  if (bytes.length > most) {
    throw new Error("A stream is too large")
  }

  return bytes.length
}

// Counts what streams hold unpacked, each as often as it is asked for, and throws once
// they pass `most` together. Each different stream is unpacked once.
export function unpackLimit(most: number) {
  const sizes = new Map<PDFObject, number>()
  let left = most

  return (stream: PDFObject | undefined) => {
    if (!(stream instanceof PDFRawStream)) {
      throw new TypeError("What a page says is no stream")
    }

    const size = sizes.get(stream) ?? unpackedSize(stream, Math.max(left, 0))

    sizes.set(stream, size)
    left -= size

    if (left < 0) {
      throw new Error("Its streams hold too much")
    }

    return size
  }
}

// The most that the streams holding a file's objects may unpack to, in bytes. The
// library keeps every object of them in memory.
const MOST_OBJECTS = 50 * 1024 * 1024

// Reads as the library's own, and measures a stream of objects before it is unpacked.
class LimitedParser extends PDFParser {
  private readonly count = unpackLimit(MOST_OBJECTS)

  isOver = false

  override parseObject(): PDFObject {
    const object = super.parseObject()

    // As the library decides which streams it unpacks while it reads.
    const type =
      object instanceof PDFRawStream ? object.dict.lookup(TYPE) : undefined

    if (type instanceof PDFName && HOLDS_OBJECTS.has(type)) {
      try {
        this.count(object)
      } catch (error) {
        // The library goes on after an object it cannot read, so it is said afterwards.
        this.isOver = true

        throw error
      }
    }

    return object
  }
}

// More pages than any drawing pack has.
export const MOST_PAGES = 1000

// Counts the pages before the library lists them. A small file can name one page, or a
// branch of its pages, so many times that listing them takes hours.
function countPages(source: PDFDocument) {
  let pages = 0
  let visits = 0

  const walk = (node: PDFPageTree) => {
    const kids = node.Kids()

    for (let index = 0; index < kids.size(); index += 1) {
      const kid = kids.lookup(index)

      visits += 1
      pages += kid instanceof PDFPageTree ? 0 : 1

      // A branch holds a page at least, so there are fewer branches than pages.
      if (pages > MOST_PAGES || visits > 4 * MOST_PAGES) {
        throw new Error("It has too many pages")
      }

      if (kid instanceof PDFPageTree) {
        walk(kid)
      }
    }
  }

  walk(source.catalog.Pages())

  if (pages === 0) {
    throw new Error("It has no pages")
  }
}

// The file as the library reads it, or an error for one that is damaged, locked, or
// holds more than the limits allow. Its pages can then be listed.
export async function loadLimited(bytes: Uint8Array): Promise<PDFDocument> {
  const parser = new LimitedParser(bytes, ParseSpeeds.Slow)
  const context = await parser.parseDocument()

  if (parser.isOver) {
    throw new Error("Its objects hold too much")
  }

  // SAFETY: PDFDocument.load does the same with the library's own parser, and offers no
  // way to give it another. Its constructor takes what was read, whether a locked file
  // is read anyway, and whether to write today's date into it. One that asks for a
  // password throws here.
  const source = Reflect.construct(PDFDocument, [
    context,
    false,
    false,
  ]) as PDFDocument

  countPages(source)

  return source
}
