import { describe, expect, it, vi } from "vitest"

import {
  manyNumbersPdf,
  repeatingPdf,
  samplePdf,
  textAfterPdf,
} from "../testing/sample-files"

import { openFile } from "./attached-files"
import { newTotals } from "./limited-pdf"

describe("what the files of one download may use together", () => {
  it("counts the reading steps of a refused file, and gives its objects back", async () => {
    vi.spyOn(console, "error").mockReturnValue()

    const totals = newTotals()
    const before = { ...totals }

    await expect(
      openFile(await textAfterPdf(`a${"1".repeat(100_000)}`), totals)
    ).resolves.toBeUndefined()

    // Twenty for each of its bytes, and a million.
    expect(before.steps - totals.steps).toBeGreaterThan(3_000_000)
    expect(before.steps - totals.steps).toBeLessThan(3_100_000)
    expect(totals).toStrictEqual({ ...before, steps: totals.steps })
  })

  it("counts what a file that is attached holds", async () => {
    const totals = newTotals()
    const before = { ...totals }

    await expect(
      openFile(await samplePdf([{ text: "Stands" }]), totals)
    ).resolves.toBeDefined()

    for (const of of [
      "objects",
      "steps",
      "written",
      "pieces",
      "drawn",
    ] as const) {
      expect(totals[of], of).toBeLessThan(before[of])
    }
  })

  it("refuses a file that takes more than is left, and tries the next", async () => {
    vi.spyOn(console, "error").mockReturnValue()
    vi.spyOn(console, "warn").mockReturnValue()

    const megabyte = 1024 * 1024
    const good = await samplePdf([{ text: "Stands" }])

    // What is written on its pages unpacks to 200 MB: under the limit of one file.
    const written = await repeatingPdf({ pages: 200, times: 1, size: megabyte })

    const cases = [
      { of: "written", bytes: written, left: 100 * megabyte },
      { of: "objects", bytes: await manyNumbersPdf(100_000), left: 50_000 },
      { of: "steps", bytes: await manyNumbersPdf(100_000), left: 50_000 },
      { of: "pieces", bytes: good, left: 0 },
      { of: "drawn", bytes: good, left: 10 },
    ] as const

    for (const { of, bytes, left } of cases) {
      const totals = { ...newTotals(), [of]: left }

      await expect(openFile(bytes, totals), of).resolves.toBeUndefined()

      // Never under nothing, and not a number that is none.
      for (const each of Object.values(totals)) {
        expect(each, of).toBeGreaterThanOrEqual(0)
      }

      const fresh = newTotals()

      await expect(openFile(bytes, fresh), of).resolves.toBeDefined()
      await expect(openFile(good, fresh), of).resolves.toBeDefined()
    }
  }, 60_000)
})
