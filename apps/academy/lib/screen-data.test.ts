import { describe, expect, it } from "vitest"

import { screenData } from "./screen-data"

const fileWith = (phase: Record<string, string | number | boolean | null>) => ({
  schema_version: 1,
  exported_at: "2027-01-12T14:05:00.000Z",
  project: { id: "IGA-2026-008", title: "Grater", route: "AC-PD" },
  phase: { workbook: "02A", title: "P1 Brief and specifications", ...phase },
  tool_id: "02A-P1.6",
  tool_name: "P1.6 Master Design Spec",
  fields: [],
  payload: {},
  worked_out: {},
  files: [],
  sha256_hash: "0".repeat(64),
})

const accepts = (file: ReturnType<typeof fileWith>) =>
  screenData.safeParse(file).success

describe("the format of a screen's data", () => {
  it.each([
    ["open", null, false],
    ["in_review", null, false],
    ["skipped", null, false],
    ["approved", 2, false],
    ["approved", 1, true],
  ])("takes %s with version %s and thesis only %s", (state, version, only) => {
    expect(accepts(fileWith({ state, version, thesis_only: only }))).toBe(true)
  })

  it.each([
    ["open", 1, false],
    ["skipped", null, true],
    ["approved", null, false],
    ["approved", 0, false],
    ["sent_back", null, false],
  ])(
    "refuses %s with version %s and thesis only %s",
    (state, version, only) => {
      expect(accepts(fileWith({ state, version, thesis_only: only }))).toBe(
        false
      )
    }
  )

  it("takes a key added later, and refuses another number of the format", () => {
    const file = fileWith({ state: "open", version: null, thesis_only: false })

    expect(accepts(Object.assign({ added_later: "x" }, file))).toBe(true)
    expect(accepts({ ...file, schema_version: 2 })).toBe(false)
  })
})
