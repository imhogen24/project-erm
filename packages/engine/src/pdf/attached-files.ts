import { spawn } from "node:child_process"
import { readFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { z } from "zod"

// The PDF files that people attach, read in a process of its own that is stopped from
// here (attached-files-helper.mjs). A small file can keep the PDF library busy for
// minutes or make it fill the memory, in more ways than can be counted. So this process
// never opens one: it hands the bytes over, waits, and gets a finished PDF or nothing.
//
// It is a process and not a thread. A thread that asks for one very large piece of
// memory ends the whole app with it, whatever its own limit is.

const MEGABYTE = 1024 * 1024

const SECOND = 1000

export type PageSize = { width: number; height: number }

// The pages of a file alone, redrawn, as a PDF of their own.
export type OpenedFile = { pages: PageSize[]; pdf: Buffer }

// What the helper may use for one task.
type Limits = {
  // In milliseconds.
  time: number
  // All of its memory, also what is not in its heap.
  memory: number
  // The PDF it gives back.
  size: number
}

const ONE_FILE: Limits = {
  time: 8 * SECOND,
  memory: 600 * MEGABYTE,
  size: 50 * MEGABYTE,
}

// It opens all of them at once, each redrawn and within its limits by then.
const JOINING: Limits = {
  time: 40 * SECOND,
  memory: 750 * MEGABYTE,
  size: 300 * MEGABYTE,
}

// The heap of the helper, in megabytes. What is unpacked is not in it.
const HEAP = 384

// How long the files of one download may take to read, and how large they may be once
// they are redrawn.
const ALL_FILES = { time: 60 * SECOND, size: 150 * MEGABYTE, pages: 2000 }

// How many downloads have a helper at the same time, and how long another one waits.
const MOST_AT_ONCE = 2

const LONGEST_WAIT = 60 * SECOND

// How often the memory of the helper is looked at.
const LOOK = 50

const pageSizes = z
  .array(z.object({ width: z.number(), height: z.number() }))
  .max(ALL_FILES.pages)

const helperUrl = new URL("./attached-files-helper.mjs", import.meta.url)

// In Node, Vitest and Next.js Route Handlers `helperUrl.href` is a `file://` URL.
// In Next.js Turbopack SSR / Server Action chunks, `new URL(...)` is wrapped in a
// relativeURL pointing at `/_next/static/media/...` which is not on disk under `.next`,
// so resolve the helper from its source path (traced via outputFileTracingIncludes).
const scriptPath = () =>
  helperUrl.href.startsWith("file:")
    ? fileURLToPath(helperUrl.href)
    : path.join(
        process.cwd(),
        "../../packages/engine/src/pdf/attached-files-helper.mjs"
      )

// How much memory a process has, in bytes. Only Linux says so in a file. Elsewhere,
// such as on a developer's Mac, the limits on its time and its heap are the ones left.
function memoryOf(pid: number | undefined): number {
  try {
    const status = readFileSync(`/proc/${pid}/status`, "utf8")

    return Number(/VmRSS:\s+(\d+)/.exec(status)?.[1] ?? 0) * 1024
  } catch {
    return 0
  }
}

// Does one task with these groups of bytes in a process of its own, and gives what it
// answers. It throws when that process fails, or is stopped at one of its limits.
function helped(
  task: "read" | "join",
  groups: readonly (readonly Buffer[])[],
  limits: Limits
): Promise<OpenedFile> {
  return new Promise((resolve, reject) => {
    const helper = spawn(
      process.execPath,
      [`--max-old-space-size=${HEAP}`, "--no-warnings", scriptPath(), task],
      // Nothing of the app's own: it holds passwords, and may set another heap.
      { env: { NODE_ENV: "production" } }
    )

    const answer: Buffer[] = []
    let size = 0
    let said = ""
    let stopped: string | undefined

    const stop = (why: string) => {
      stopped ??= why
      helper.kill("SIGKILL")
    }

    const late = setTimeout(() => stop("It took too long"), limits.time)

    const watch = setInterval(() => {
      if (memoryOf(helper.pid) > limits.memory) {
        stop("It took too much memory")
      }
    }, LOOK)

    helper.stdout.on("data", (chunk: Buffer) => {
      answer.push(chunk)
      size += chunk.length

      if (size > limits.size) {
        stop("It became too large")
      }
    })

    helper.stderr.on("data", (chunk: Buffer) => {
      said = `${said}${chunk.toString("utf8")}`.slice(0, 2000)

      // It would now write all of its memory to the disk first.
      if (said.includes("FATAL ERROR")) {
        stop("Its heap was full")
      }
    })

    // It ended before it took everything, which `close` tells.
    helper.stdin.on("error", () => undefined)

    const done = () => {
      clearTimeout(late)
      clearInterval(watch)
    }

    helper.on("error", (error) => {
      done()
      reject(error)
    })

    // Once it is gone, and its memory with it.
    helper.on("close", (code) => {
      done()

      if (stopped !== undefined || code !== 0) {
        reject(new Error(stopped ?? said))

        return
      }

      try {
        const all = Buffer.concat(answer)
        const end = all.indexOf("\n")

        resolve({
          pages: pageSizes.parse(JSON.parse(all.toString("utf8", 0, end))),
          pdf: all.subarray(end + 1),
        })
      } catch (error) {
        reject(error)
      }
    })

    const lengths = groups.map((group) => group.map((part) => part.length))

    helper.stdin.write(`${JSON.stringify(lengths)}\n`)

    for (const part of groups.flat()) {
      helper.stdin.write(part)
    }

    helper.stdin.end()
  })
}

// Too many downloads read files at this moment, and this one waited long enough.
export class TooManyDownloadsError extends Error {
  constructor() {
    super("Too many downloads read files at the same time")

    this.name = "TooManyDownloadsError"
  }
}

let atWork = 0

const waiting: (() => void)[] = []

// Does this when it is its turn: the first that came is the first that goes on.
export async function inTurn<Result>(
  work: () => Promise<Result>,
  longestWait = LONGEST_WAIT
): Promise<Result> {
  if (atWork >= MOST_AT_ONCE) {
    await new Promise<void>((resolve, reject) => {
      const goOn = () => {
        clearTimeout(enough)
        resolve()
      }

      const enough = setTimeout(() => {
        waiting.splice(waiting.indexOf(goOn), 1)
        reject(new TooManyDownloadsError())
      }, longestWait)

      waiting.push(goOn)
    })
  } else {
    atWork += 1
  }

  try {
    return await work()
  } finally {
    const next = waiting.shift()

    // The next one has this turn, or it is free.
    if (next) {
      next()
    } else {
      atWork -= 1
    }
  }
}

const within = async <Result>(time: number, work: Promise<Result>) => {
  let late: ReturnType<typeof setTimeout> | undefined

  try {
    return await Promise.race([
      work,
      new Promise<never>((_resolve, reject) => {
        late = setTimeout(
          () => reject(new Error("The storage took too long")),
          time
        )
      }),
    ])
  } finally {
    clearTimeout(late)
  }
}

// Reads the files of one download, one after the other, each by itself. It gives nothing
// for one that is damaged, locked, no PDF at all or stopped at a limit, and goes on.
export async function openFiles(
  files: readonly ((() => Promise<Buffer>) | undefined)[]
): Promise<(OpenedFile | undefined)[]> {
  const end = performance.now() + ALL_FILES.time
  const left = { size: ALL_FILES.size, pages: ALL_FILES.pages }
  const opened: (OpenedFile | undefined)[] = []

  for (const read of files) {
    try {
      const timeLeft = () => {
        const time = end - performance.now()

        if (time <= 0) {
          throw new Error("The files of this download took too long")
        }

        return time
      }

      const bytes = read && (await within(timeLeft(), read()))

      const file =
        bytes &&
        (await helped("read", [[bytes]], {
          ...ONE_FILE,
          time: Math.min(ONE_FILE.time, timeLeft()),
          size: Math.min(ONE_FILE.size, left.size),
        }))

      if (file && file.pages.length > left.pages) {
        throw new Error("The files of this download have too many pages")
      }

      left.size -= file?.pdf.length ?? 0
      left.pages -= file?.pages.length ?? 0
      opened.push(file)
    } catch (error) {
      console.error("A file could not be attached", error)
      opened.push(undefined)
    }
  }

  return opened
}

// The document with the files after it. The PDFs of `sheets` together have a page for each
// of theirs, in their order: the page before each file, and for each page of a file what
// goes over it.
export async function joined(
  document: Buffer,
  sheets: readonly Buffer[],
  files: readonly (OpenedFile | undefined)[]
): Promise<Buffer> {
  const attached = files.map((file) => file?.pdf ?? Buffer.alloc(0))

  return (await helped("join", [[document], sheets, attached], JOINING)).pdf
}
