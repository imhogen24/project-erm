import { constants, inflateSync } from "node:zlib"

import {
  PDFArray,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFObjectStreamParser,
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

// The most that the streams holding a file's objects may unpack to, in bytes.
const MOST_PACKED_OBJECTS = 50 * 1024 * 1024

// The most objects a file may hold, each number, name, list and dictionary counted. The
// library keeps every one in memory and reads a large one without a pause: at the worst
// some hundred megabytes and some seconds. A drawing pack or a report of the largest
// size an app attaches has a part of it.
const MOST_OBJECTS = 1_000_000

// The most objects the tables at the end of a file may promise. The library makes an
// entry for each, whether the table holds it or not.
const MOST_ENTRIES = 500_000

// The widest a number in such a table is, in bytes.
const WIDEST_ENTRY = 8

const OBJECTS = PDFName.of("ObjStm")

const TABLE = PDFName.of("XRef")

// The objects of a stream of objects, each counted as it is read. The library's own
// reads them without a limit, and one object as often as the stream names its place.
class CountedObjects extends PDFObjectStreamParser {
  constructor(
    stream: PDFRawStream,
    private readonly count: (objects: number) => void
  ) {
    super(stream)
  }

  override parseObject(): PDFObject {
    this.count(1)

    return super.parseObject()
  }
}

// Reads as the library's own, and counts all that a small file can make large before
// the library makes it.
class LimitedParser extends PDFParser {
  private readonly unpack = unpackLimit(MOST_PACKED_OBJECTS)

  private objects = 0

  private entries = 0

  isOver = false

  // The library goes on after an object it cannot read, so it is told again below.
  private refuse(why: string): never {
    this.isOver = true

    throw new Error(why)
  }

  private readonly count = (objects: number) => {
    this.objects += objects

    if (!(this.objects <= MOST_OBJECTS)) {
      this.refuse("It holds too many objects")
    }
  }

  // Read at the start of every object, also of one the library tries again as damaged:
  // so reading ends here once the file is refused.
  protected override parseRawInt(): number {
    if (this.isOver) {
      throw new Error("It holds more than the limits allow")
    }

    return super.parseRawInt()
  }

  private countEntries({ dict }: PDFRawStream) {
    const index = dict.lookup(PDFName.of("Index"))
    const widths = dict.lookup(PDFName.of("W"))

    const numbers = (list: PDFArray, from: number, step: number) =>
      Array.from({ length: Math.ceil((list.size() - from) / step) }, (_, at) =>
        list.lookup(from + at * step)
      ).flatMap((each) => (each instanceof PDFNumber ? [each.asNumber()] : []))

    const size = dict.lookup(PDFName.of("Size"))

    // As the library reads them: the second of each pair, or how many the file has.
    const promised =
      index instanceof PDFArray
        ? numbers(index, 1, 2)
        : size instanceof PDFNumber
          ? [size.asNumber()]
          : []

    this.entries += promised.reduce(
      (total, each) => total + Math.max(each, 0),
      0
    )

    const isWide =
      widths instanceof PDFArray &&
      numbers(widths, 0, 1).some((width) => !(width <= WIDEST_ENTRY))

    if (!(this.entries <= MOST_ENTRIES) || isWide) {
      this.refuse("Its table promises too much")
    }
  }

  private measure(stream: PDFRawStream) {
    try {
      this.unpack(stream)
    } catch (error) {
      this.refuse(String(error))
    }
  }

  // The objects of a stream of objects, read here in place of the library.
  private readObjects(stream: PDFRawStream) {
    const promised = stream.dict.lookup(PDFName.of("N"))

    // It makes a place for each one promised before it reads any.
    this.count(promised instanceof PDFNumber ? promised.asNumber() : 0)

    // With nothing to wait for it reads all of them before it returns. One that is
    // damaged is left out, as the library leaves it.
    void new CountedObjects(stream, this.count)
      .parseIntoContext()
      .catch(() => undefined)

    if (this.isOver) {
      this.refuse("It holds too many objects")
    }
  }

  override parseObject(): PDFObject {
    this.count(1)

    const object = super.parseObject()

    // As the library decides which streams it unpacks while it reads.
    const type =
      object instanceof PDFRawStream ? object.dict.lookup(TYPE) : undefined

    if (!(object instanceof PDFRawStream) || !(type instanceof PDFName)) {
      return object
    }

    if (type === TABLE) {
      this.countEntries(object)
      this.measure(object)
    }

    if (type === OBJECTS) {
      this.measure(object)
      this.readObjects(object)

      // Without its stream, so the library does not read its objects again.
      return object.dict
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
