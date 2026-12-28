import type { JsonObject } from "@imhogen/engine/db/schema"
import type { Field } from "@imhogen/engine/tools/define-tool"
import { describe, expect, it } from "vitest"

import { RESEARCH_BRIEF, PROBLEM_FILTER } from "@/lib/tool-id"
import { researchBrief } from "@/workbooks/04A/research-brief"

import { isUntouched } from "./untouched"

const fields: readonly Field[] = researchBrief.fields

const untouched = (
  values: JsonObject,
  records: Record<string, JsonObject | undefined> = {}
) => isUntouched(RESEARCH_BRIEF, values, fields, { records })

// The rows the screen opens on, with what they start with and the app fills in.
const opened = (row: JsonObject = {}): JsonObject => ({
  brief: [{ status: "Failed" }],
  clarifications: [{}, row],
})

describe("a phase nobody has typed in yet", () => {
  it("is untouched as its last screen opens", () => {
    expect(untouched({})).toBe(true)
    expect(untouched(opened())).toBe(true)
    // What the screen copies from another phase is nobody's answer.
    expect(untouched(opened(), { [RESEARCH_BRIEF]: {} })).toBe(true)
  })

  it("is not once something is typed here, or another of its screens was saved", () => {
    const table = fields.find(({ key }) => key === "clarifications")!

    const typed =
      table.type === "table"
        ? table.columns.find(
            ({ systemFilled, numbered }) => !systemFilled && !numbered
          )!.key
        : ""

    expect(untouched(opened({ [typed]: "Why?" }))).toBe(false)
    expect(untouched(opened(), { [PROBLEM_FILTER]: {} })).toBe(false)
  })
})
