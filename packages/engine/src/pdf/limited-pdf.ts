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

// What all the files of one download may still use together. A file alone stays under its
// own limits, and twenty such files would still fill the server's memory.
export type Totals = {
  objects: number
  entries: number
  steps: number
  packedObjects: number
  written: number
  pieces: number
  drawn: number
}

const MEGABYTE = 1024 * 1024

// Made once for a download, and given to each of its files in turn.
export const newTotals = (): Totals => ({
  // Twice what one file may hold: see MOST_OBJECTS.
  objects: 2_000_000,
  entries: 1_000_000,
  steps: MOST_STEPS_TOGETHER,
  packedObjects: 200 * MEGABYTE,
  written: 500 * MEGABYTE,
  pieces: 100_000,
  drawn: 150 * MEGABYTE,
})

// One limit of one file: what it has used, under its own limit and under what is left
// for the download.
export type Meter = {
  left: () => number
  take: (amount: number) => void
  giveBack: () => void
}

function meter(most: number, totals: Totals, of: keyof Totals): Meter {
  let used = 0

  return {
    left: () => Math.max(Math.min(most - used, totals[of]), 0),
    // Throws before anything is counted, so a total is never passed. What is no number
    // is too much.
    take(amount) {
      if (!(amount >= 0 && amount <= most - used && amount <= totals[of])) {
        throw new Error(`It uses too much: ${of}`)
      }

      used += amount
      totals[of] -= amount
    },
    giveBack() {
      totals[of] += used
      used = 0
    },
  }
}

// The most that the streams holding a file's objects may unpack to, in bytes.
const MOST_PACKED_OBJECTS = 50 * MEGABYTE

// The most objects a file may hold, each number, name, list and dictionary counted. The
// library keeps every one in memory and reads a large one without a pause: at the worst
// some hundred megabytes and some seconds. A drawing pack or a report of the largest
// size an app attaches has a part of it.
const MOST_OBJECTS = 1_000_000

// The most objects the tables at the end of a file may promise. The library makes an
// entry for each, whether the table holds it or not.
const MOST_ENTRIES = 500_000

// The reading steps a file may take: one for each time the library takes a byte. It
// reads a damaged file again from every byte, so a small one can take minutes. A file
// in order takes up to four steps for a byte of itself and of its unpacked streams of
// objects, and six where it does not say how long its streams are.
const STEPS_A_BYTE = 20

const STEPS_FOR_ANY_FILE = 1_000_000

// The most steps that unpacked streams of objects add. They unpack from a few kilobytes
// to fifty megabytes, so without this a small file could take a thousand million steps.
// A file under MOST_OBJECTS takes fewer for them. The slowest steps go at some ten
// million a second, so this is five seconds at the worst.
const MOST_STEPS_UNPACKED = 50_000_000

// And all files of a download, with a pause after each.
const MOST_STEPS_TOGETHER = 1_000_000_000

// The limits of one file. Where a limit is passed the file is refused.
export type Budget = {
  objects: Meter
  entries: Meter
  packedObjects: Meter
  written: Meter
  pieces: Meter
  drawn: Meter
  // How many reading steps a file of so many bytes may take, with so many more that
  // its streams of objects unpack to, and those it took.
  steps: (bytes: number, unpacked: number) => number
  spend: (steps: number) => void
  // Gives back what a refused file held in memory, as it holds it no longer. The work
  // it asked for is done, and stays counted.
  refused: () => void
}

export function newBudget(totals: Totals, limits: FileLimits): Budget {
  const objects = meter(MOST_OBJECTS, totals, "objects")
  const entries = meter(MOST_ENTRIES, totals, "entries")
  const drawn = meter(limits.drawn, totals, "drawn")

  return {
    objects,
    entries,
    drawn,
    packedObjects: meter(MOST_PACKED_OBJECTS, totals, "packedObjects"),
    written: meter(limits.written, totals, "written"),
    pieces: meter(limits.pieces, totals, "pieces"),
    steps: (bytes, unpacked) =>
      Math.min(
        STEPS_A_BYTE * bytes +
          STEPS_FOR_ANY_FILE +
          Math.min(STEPS_A_BYTE * unpacked, MOST_STEPS_UNPACKED),
        totals.steps
      ),
    spend(steps) {
      totals.steps -= steps
    },
    refused() {
      objects.giveBack()
      entries.giveBack()
      drawn.giveBack()
    },
  }
}

// The limits that the one who redraws the pages sets.
export type FileLimits = { written: number; pieces: number; drawn: number }

// Counts what streams hold unpacked, each as often as it is asked for, and throws once
// they pass the limit together. Each different stream is unpacked once.
export function unpackLimit(limit: Meter) {
  const sizes = new Map<PDFObject, number>()

  return (stream: PDFObject | undefined) => {
    if (!(stream instanceof PDFRawStream)) {
      throw new TypeError("What a page says is no stream")
    }

    const size = sizes.get(stream) ?? unpackedSize(stream, limit.left())

    sizes.set(stream, size)
    limit.take(size)

    return size
  }
}

// The widest a number in such a table is, in bytes.
const WIDEST_ENTRY = 8

const OBJECTS = PDFName.of("ObjStm")

const TABLE = PDFName.of("XRef")

// What the library takes its bytes from.
type Bytes = { next: () => number }

// And what that keeps: its bytes, the place of the next one, and where that is on the
// page, for the errors it writes.
type Reading = Bytes & {
  bytes: Uint8Array
  idx: number
  line: number
  column: number
}

const NEW_LINE = 10

// The objects of a stream of objects, each counted as it is read. The library's own
// reads them without a limit, and one object as often as the stream names its place.
class CountedObjects extends PDFObjectStreamParser {
  constructor(
    stream: PDFRawStream,
    private readonly count: (objects: number) => void,
    watch: (bytes: Bytes) => void
  ) {
    super(stream)

    watch(this.bytes)
  }

  override parseObject(): PDFObject {
    this.count(1)

    return super.parseObject()
  }
}

// Reads as the library's own, and counts all that a small file can make large before
// the library makes it.
class LimitedParser extends PDFParser {
  private readonly unpack: ReturnType<typeof unpackLimit>

  // In one place for all that read, and plain, as it is counted at every byte.
  private readonly reading = { steps: 0, allowed: 0 }

  // What its streams of objects have unpacked to.
  private unpacked = 0

  isOver = false

  private readonly size: number

  constructor(
    bytes: Uint8Array,
    private readonly budget: Budget
  ) {
    super(bytes, ParseSpeeds.Slow)

    this.unpack = unpackLimit(budget.packedObjects)
    this.size = bytes.length
    this.reading.allowed = budget.steps(this.size, 0)

    // Before the first byte is read.
    this.watch(this.bytes)
  }

  get stepsTaken() {
    return this.reading.steps
  }

  // The library goes on after an object it cannot read, so it is told again at the
  // next byte it takes.
  private refuse(why: string): never {
    this.isOver = true
    this.reading.allowed = 0

    throw new Error(why)
  }

  // Counts each byte the library takes from here on, as often as it takes it, and
  // gives none once the file is refused: so all reading ends there.
  private readonly watch = (bytes: Bytes) => {
    const { reading } = this

    // SAFETY: these are the library's own fields, private only to the type checker, and
    // looked at below. Its own `next` does the same with them, and calling it from here
    // costs four times as much at every byte.
    const raw = bytes as Reading

    // Should the library change them, no file is attached and the tests say so.
    if (!(raw.bytes instanceof Uint8Array) || !Number.isInteger(raw.idx)) {
      throw new TypeError("The library reads in another way")
    }

    bytes.next = () => {
      // Before the step is counted, so no more are counted than are allowed.
      if (reading.steps >= reading.allowed) {
        this.refuse("It takes too long to read")
      }

      reading.steps += 1

      // Past the end there is none. The library gives nothing there, which is equal to
      // no byte and found in no list, as this is.
      const byte = raw.bytes[raw.idx] ?? Number.NaN

      raw.idx += 1

      if (byte === NEW_LINE) {
        raw.line += 1
        raw.column = 0
      } else {
        raw.column += 1
      }

      return byte
    }
  }

  private take(limit: Meter, amount: number) {
    try {
      limit.take(amount)
    } catch (error) {
      this.refuse(String(error))
    }
  }

  private readonly count = (objects: number) => {
    this.take(this.budget.objects, objects)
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

    this.take(
      this.budget.entries,
      promised.reduce((total, each) => total + Math.max(each, 0), 0)
    )

    const isWide =
      widths instanceof PDFArray &&
      numbers(widths, 0, 1).some((width) => !(width <= WIDEST_ENTRY))

    if (isWide) {
      this.refuse("Its table promises too much")
    }
  }

  private measure(stream: PDFRawStream) {
    try {
      return this.unpack(stream)
    } catch (error) {
      return this.refuse(String(error))
    }
  }

  // The objects of a stream of objects, read here in place of the library.
  private readObjects(stream: PDFRawStream, size: number) {
    const promised = stream.dict.lookup(PDFName.of("N"))

    // It makes a place for each one promised before it reads any.
    this.count(promised instanceof PDFNumber ? promised.asNumber() : 0)

    // What is unpacked is read as the file itself is.
    this.unpacked += size
    this.reading.allowed = this.budget.steps(this.size, this.unpacked)

    // With nothing to wait for it reads all of them before it returns. One that is
    // damaged is left out, as the library leaves it.
    void new CountedObjects(stream, this.count, this.watch)
      .parseIntoContext()
      .catch(() => undefined)

    if (this.isOver) {
      this.refuse("It holds more than the limits allow")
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
      this.readObjects(object, this.measure(object))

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
export async function loadLimited(
  bytes: Uint8Array,
  budget: Budget
): Promise<PDFDocument> {
  const parser = new LimitedParser(bytes, budget)

  // Also of a file that is refused.
  const context = await parser.parseDocument().finally(() => {
    budget.spend(parser.stepsTaken)
  })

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
