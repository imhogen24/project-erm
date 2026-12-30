import { describe, expect, it } from "vitest"

import { readImportFile } from "./import-file"

const screen = {
  requestId: "IGA-2026-463",
  tool: { id: "02A-P1.6", name: "Master Design Spec" },
}

const file = {
  schema_version: 1,
  exported_at: "2027-01-12T09:00:00.000Z",
  project: { id: "IGA-2026-463", title: "Cassava Peeler", route: "AC-PD" },
  phase: {
    workbook: "02A",
    title: "P1 Brief and specifications",
    state: "open",
    version: null,
    thesis_only: false,
  },
  tool_id: "02A-P1.6",
  tool_name: "P1.6 Master Design Spec",
  fields: [],
  payload: {},
  worked_out: {},
  files: [],
  sha256_hash: "0".repeat(64),
}

const problemOf = (content: string) => readImportFile(content, screen).problem

const problemWith = (change: Parameters<typeof JSON.stringify>[0]) =>
  problemOf(JSON.stringify({ ...file, ...change }))

const NOT_OURS =
  "This is not a data file from Academy. Use Export, Data (JSON) to get one."

describe("which file is accepted", () => {
  it("takes one of this screen, whatever its phase and its hash", () => {
    expect(problemWith({})).toBeUndefined()
    expect(problemOf(`\uFEFF${JSON.stringify(file)}`)).toBeUndefined()
    expect(
      problemWith({
        phase: { ...file.phase, state: "approved", version: 3 },
      })
    ).toBeUndefined()
  })

  it("refuses one over 1 MB before it is read, and takes one of exactly 1 MB", () => {
    const text = JSON.stringify(file)
    const filled = text.padEnd(1024 * 1024, " ")

    expect(problemOf(filled)).toBeUndefined()
    expect(problemOf(`${filled} `)).toBe("This file is larger than 1 MB.")
    // Counted in bytes, not in letters.
    expect(problemOf("₵".repeat(400_000))).toBe(
      "This file is larger than 1 MB."
    )
  })

  it("refuses what is no data file", () => {
    expect(problemOf("\u0089PNG\r\n")).toBe(NOT_OURS)
    expect(problemOf("")).toBe(NOT_OURS)
    expect(problemOf("[]")).toBe(NOT_OURS)
    expect(problemWith({ schema_version: "1" })).toBe(NOT_OURS)
    expect(problemWith({ schema_version: undefined })).toBe(NOT_OURS)
    expect(problemWith({ payload: [] })).toBe(NOT_OURS)
    expect(problemWith({ sha256_hash: undefined })).toBe(NOT_OURS)
    expect(problemOf("[".repeat(200_000))).toBe(NOT_OURS)
  })

  it("refuses a text the database cannot hold", () => {
    expect(problemWith({ payload: { aim: "a\u0000b" } })).toBe(NOT_OURS)
    expect(problemWith({ payload: { aim: ["\uD800"] } })).toBe(NOT_OURS)
  })

  it("says so of another format, also when the rest does not fit", () => {
    const words = "This file has a format this version of Academy cannot read."

    expect(problemWith({ schema_version: 2 })).toBe(words)
    expect(problemOf(JSON.stringify({ schema_version: 2 }))).toBe(words)
  })

  it("names the other project, then the other screen", () => {
    const project = { ...file.project, id: "IGA-2026-008" }

    const other = { tool_id: "02A-P1.1", tool_name: "P1.1 Design Brief" }

    expect(problemWith({ project, ...other })).toBe(
      "This file is from another project: IGA-2026-008."
    )
    expect(problemWith(other)).toBe(
      "This file is from another screen: P1.1 Design Brief."
    )
  })
})
