import { readdirSync, readFileSync } from "node:fs"

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import {
  doublingPdf,
  emptyBlocks,
  loopPdf,
  packedObjectPdf,
  repeatingPdf,
  samplePdf,
  sharingPdf,
  tablePdf,
  textAfterPdf,
} from "../testing/sample-files"

import { inTurn, openFiles, TooManyDownloadsError } from "./attached-files"

const MEGABYTE = 1024 * 1024

const SECOND = 1000

const given = (bytes: Buffer) => () => Promise.resolve(bytes)

const isLinux = process.platform === "linux"

beforeAll(() => {
  vi.spyOn(console, "error").mockReturnValue()
})

afterAll(() => {
  vi.restoreAllMocks()
})

// How long this thread answered nobody while it did something, at the longest.
async function longestPause(work: () => Promise<void>): Promise<number> {
  let last = performance.now()
  let longest = 0

  const look = () => {
    const now = performance.now()

    longest = Math.max(longest, now - last)
    last = now
  }

  const pulse = setInterval(look, 5)

  await work()
  clearInterval(pulse)
  look()

  return longest
}

// The helpers that still run, of this process.
const helpers = () =>
  readdirSync("/proc").filter((name) => {
    try {
      return (
        readFileSync(`/proc/${name}/cmdline`, "utf8").includes(
          "attached-files-helper"
        ) &&
        readFileSync(`/proc/${name}/status`, "utf8").includes(
          `PPid:\t${process.pid}\n`
        )
      )
    } catch {
      return false
    }
  })

// Each was made to keep the library busy for minutes, or to fill the memory.
const hostile = {
  "a name of 40 MB": () => packedObjectPdf(`/N1${"a".repeat(40 * MEGABYTE)}`),
  "a number of 40 MB": () => packedObjectPdf("1".repeat(40 * MEGABYTE)),
  "a list of 50 million dictionaries": () =>
    packedObjectPdf(`[${"<<>>".repeat(50_000_000)}]`),
  // Asks for one piece of memory so large that a thread would end the app with it.
  "a table that promises 200 million objects": () => tablePdf(200_000_000),
  "5 MB of letters between two objects": () =>
    textAfterPdf("a".repeat(5_000_000)),
  "5 MB of digits between two objects": () =>
    textAfterPdf(`a${"1".repeat(5_000_000)}`),
  "250,000 numbers between two objects": () =>
    textAfterPdf(`a${"1 ".repeat(250_000)}`),
  "450,000 beginnings of an object": () =>
    textAfterPdf("1 0 %x\n".repeat(450_000)),
  "a loop around a stream of 5 MB": () =>
    loopPdf("", Buffer.alloc(5 * MEGABYTE, " ")),
  "a loop around a table of empty blocks": () =>
    loopPdf(
      "/Type /XRef /Size 1 /W [1 2 1] /Filter /FlateDecode",
      emptyBlocks(60_000)
    ),
  "20 pages in 1,000 pieces of empty blocks": () =>
    repeatingPdf({ pages: 20, times: 1000, stream: emptyBlocks(20_000) }),
  "one page in 1,000 pieces of more empty blocks": () =>
    repeatingPdf({ pages: 1, times: 1000, stream: emptyBlocks(200_000) }),
  "a million million pages": () => doublingPdf(40),
}

describe("a file that was made to stop the server", () => {
  // As many at a time as the server reads.
  const read = async (bytes: Buffer) => {
    const good = await samplePdf([{ text: "Stands" }])

    return inTurn(async () => {
      const start = performance.now()
      const opened = await openFiles([given(bytes), given(good)])

      return { opened, time: performance.now() - start }
    }, 200 * SECOND)
  }

  it(
    "is stopped in time, while others are answered, and the next one is attached",
    async () => {
      const files: { name: string; bytes: Buffer }[] = []

      for (const [name, make] of Object.entries(hostile)) {
        files.push({ name, bytes: await make() })
      }

      const pause = await longestPause(async () => {
        await Promise.all(
          files.map(async ({ name, bytes }) => {
            const { opened, time } = await read(bytes)

            // Eight seconds for it, and some for the next on a busy machine.
            expect(time, name).toBeLessThan(14 * SECOND)
            expect(opened[1]?.pages, name).toHaveLength(1)
          })
        )
      })

      expect(pause).toBeLessThan(2 * SECOND)
    },
    200 * SECOND
  )

  it("is not attached when its time or its heap is not enough", async () => {
    const { opened } = await read(await tablePdf(200_000_000))

    expect(opened[0]).toBeUndefined()

    const { opened: late } = await read(
      await textAfterPdf("a".repeat(25_000_000))
    )

    expect(late[0]).toBeUndefined()
  }, 60_000)

  // Its thousand pieces unpack to a gigabyte, which is not in the heap.
  it.runIf(isLinux)(
    "is stopped when it takes memory outside the heap, and leaves nothing behind",
    async () => {
      const before = process.memoryUsage.rss()

      const { opened } = await read(
        await repeatingPdf({ pages: 1, times: 1000, size: MEGABYTE })
      )

      expect(opened[0]).toBeUndefined()
      expect(helpers()).toEqual([])
      expect(process.memoryUsage.rss() - before).toBeLessThan(200 * MEGABYTE)
    },
    60_000
  )
})

describe("the files of one download", () => {
  it("may be as large as a drawing pack, and grow no larger", async () => {
    const pack = await sharingPdf(1, "contents", 24 * MEGABYTE)
    const [opened] = await openFiles([given(pack)])

    expect(opened?.pages).toHaveLength(1)
    expect(opened!.pdf.length).toBeLessThan(pack.length + MEGABYTE)
  }, 30_000)

  it("have a thousand pages each and two thousand together", async () => {
    const pages = (count: number) =>
      samplePdf(Array.from({ length: count }, () => ({ text: "Stands" })))

    const most = given(await pages(1000))

    const opened = await openFiles([
      given(await pages(1001)),
      most,
      most,
      given(await pages(1)),
    ])

    expect(opened.map((file) => file?.pages.length)).toEqual([
      undefined,
      1000,
      1000,
      undefined,
    ])
  }, 60_000)

  it("go on after one that the storage does not give", async () => {
    const good = await samplePdf([{ text: "Stands" }])

    const opened = await openFiles([
      () => Promise.reject(new Error("Gone")),
      undefined,
      given(good),
    ])

    expect(opened.map((file) => file?.pages.length)).toEqual([
      undefined,
      undefined,
      1,
    ])
  })
})

describe("the turns of the downloads", () => {
  it("lets two read at a time, and the next when one is done or fails", async () => {
    const ends = Array.from({ length: 3 }, () => Promise.withResolvers<void>())
    const started: number[] = []

    const downloads = ends.map(({ promise }, index) =>
      inTurn(async () => {
        started.push(index)
        await promise
      })
    )

    const failed = expect(downloads[0]).rejects.toThrow("Failed")

    await new Promise(setImmediate)
    expect(started).toEqual([0, 1])

    ends[0]!.reject(new Error("Failed"))
    await failed
    await new Promise(setImmediate)
    expect(started).toEqual([0, 1, 2])

    ends[1]!.resolve()
    ends[2]!.resolve()
    await Promise.all(downloads.slice(1))
  })

  it("tells one that waited too long, and keeps no turn for it", async () => {
    const end = Promise.withResolvers<void>()
    const busy = [inTurn(() => end.promise), inTurn(() => end.promise)]
    const work = vi.fn(() => Promise.resolve("done"))

    await expect(inTurn(work, 20)).rejects.toThrow(TooManyDownloadsError)
    expect(work).not.toHaveBeenCalled()

    end.resolve()
    await Promise.all(busy)
    await expect(Promise.all([inTurn(work), inTurn(work)])).resolves.toEqual([
      "done",
      "done",
    ])
  })
})
