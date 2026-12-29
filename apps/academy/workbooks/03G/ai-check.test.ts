import { describe, expect, it } from "vitest"

import { sharedKinds } from "@/lib/ai-check"
import { screenAiCheckOf } from "@/lib/ai-checks"
import { tableOf } from "@/lib/gate"
import {
  HAZOP_MATRIX,
  PARAMS_AND_SAFETY,
  SCOPE_AND_TWI,
  SOP_RELEASE,
} from "@/lib/tool-id"
import "@/lib/tools"
import { existingLine } from "@/workbooks/03H/testing"
import {
  adviceOn,
  keptOf,
  lineRecords,
  materialOn,
  note,
  warningsOn,
  withCells,
} from "@/workbooks/testing-line-ai"

import {
  HAZARD_WITHOUT_CHECK,
  NOT_LIMIT_OF_P5,
  PROTECTION_DOES_NOT_FIT,
} from "./ai-check"

const line = lineRecords()

const improved = { ...existingLine().records }

const P71 = SCOPE_AND_TWI

const P72 = PARAMS_AND_SAFETY

const guarding = (hazards: string, rows = ["SAF-01"]) =>
  rows.reduce(
    (records, id) => withCells(records, P72, "safety", id, { hazards }),
    line
  )

const allRows = tableOf(line[P72], "safety").map(({ id }) => String(id))

describe("which screens of 03G have the helper", () => {
  it("is on the breakdown and the settings only", () => {
    expect(screenAiCheckOf(P71)?.rule.sentText).toBeDefined()
    expect(screenAiCheckOf(P72)?.rule.sentText).toBeDefined()
    expect(screenAiCheckOf(SOP_RELEASE)).toBeUndefined()
  })
})

describe("Hazard without a safety check", () => {
  it("names HAZ-06 of the sheet, until a safety check does", () => {
    expect(warningsOn(P72, line)).toEqual([
      {
        kind: HAZARD_WITHOUT_CHECK,
        place: { type: "table", field: "safety" },
        key: "hazards",
        sentence: "No safety check names HAZ-06.",
        noAiAdvice: true,
        watchedCells: { hazards: "HAZ-06" },
      },
    ])
    expect(warningsOn(P72, guarding("HAZ-01, HAZ-06"))).toEqual([])
  })

  it("counts from an initial risk of 10, not 9", () => {
    // HAZ-01 has 9 and HAZ-04 has 8.
    const [found] = warningsOn(P72, guarding("HAZ-07", allRows))

    expect(found!.sentence).toBe(
      "No safety check names HAZ-02, HAZ-03, HAZ-05, HAZ-06, HAZ-08."
    )
  })

  it("names five, then how many more", () => {
    const more = ["HAZ-01", "HAZ-04"].reduce(
      (records, id) =>
        withCells(records, HAZOP_MATRIX, "hazards", id, {
          initS: "5",
          initL: "3",
        }),
      guarding("HAZ-07", allRows)
    )

    expect(warningsOn(P72, more)[0]!.sentence).toBe(
      "No safety check names HAZ-01, HAZ-02, HAZ-03, HAZ-04, HAZ-05 and 2 more."
    )
  })

  it("never asks the AI about it, and drops what it says", () => {
    const { asked, kept } = adviceOn(P72, line, [
      { key: "hazards", advice: "Nothing is needed." },
    ])

    expect(asked).toBe("")
    expect(kept).toEqual({ hazards: null })
  })
})

describe("notes on the breakdown", () => {
  it("keeps a vague word on the step and the key point, a missing number on the key point", () => {
    const at = (kind: string, cell: string, quote: string) =>
      keptOf(P71, line, note(kind, "steps", "TWI-03", cell, quote)).length

    expect(at("vague_word", "keyPoint", "trim dark eyes")).toBe(1)
    expect(at("vague_word", "step", "Trim Check")).toBe(1)
    expect(at("vague_word", "reason", "peel bits")).toBe(0)
    expect(at("missing_number", "keyPoint", "trim dark eyes")).toBe(1)
    expect(at("missing_number", "step", "Trim Check")).toBe(0)
  })

  it("never changes a cell, and refuses safely in a Why", () => {
    expect(
      keptOf(P71, line, {
        ...note("vague_word", "steps", "TWI-03", "keyPoint", "trim dark eyes"),
        mode: "change",
        cells: [{ cell: "keyPoint", value: "Trim 90 s" }],
        why: "The drum then runs safely.",
      })
    ).toMatchObject([
      { mode: "note", cells: {}, reason: sharedKinds.vague_word.fallback },
    ])
  })

  it("has a practice note for each key point with the word well, and no other", () => {
    const loose = withCells(line, P71, "steps", "TWI-03", {
      keyPoint: "Run the drum and trim well",
    })

    const { practice } = screenAiCheckOf(P71)!.rule
    const said = practice!(materialOn(P71, loose).material.sent)

    expect(keptOf(P71, loose, ...said)).toMatchObject([
      { kind: "vague_word", rowId: "TWI-03" },
    ])
    expect(practice!(materialOn(P71, line).material.sent)).toEqual([])
    expect(
      practice!(
        materialOn(
          P71,
          withCells(line, P71, "steps", "TWI-03", {
            keyPoint: "Lower the wellhead 2 m",
          })
        ).material.sent
      )
    ).toEqual([])
  })
})

describe("notes on the settings", () => {
  it("keeps Protection does not fit the hazard on the equipment only", () => {
    const ppe = note(
      PROTECTION_DOES_NOT_FIT,
      "safety",
      "SAF-04",
      "ppe",
      "Face shield"
    )

    expect(keptOf(P72, line, ppe)).toMatchObject([
      { reason: "This does not protect against the hazard of this row." },
    ])
    expect(
      keptOf(P72, line, {
        ...ppe,
        cells: [{ cell: "isolation", value: null }],
      })
    ).toEqual([])
  })

  // PRM-09 has limits of its own. CTL-05 has its alarms at 130 and 150, and CTL-04 only a
  // high one at 200.
  const own = (target: number, why: string, records = line) =>
    keptOf(
      P72,
      withCells(records, P72, "parameters", "PRM-09", {
        name: "Dryer Inlet Air",
        target,
      }),
      note(
        NOT_LIMIT_OF_P5,
        "parameters",
        "PRM-09",
        "target",
        "Dryer Inlet Air",
        why
      )
    )

  it("keeps Not the limit of P5 only outside the alarms of the variable it names", () => {
    const byId = "CTL-05 has another limit."

    expect(own(160, byId)).toMatchObject([{ mode: "note", reason: byId }])
    expect(own(120, byId)).toHaveLength(1)
    expect(
      own(160, "P5 has the Hot Air Inlet Temperature lower.")
    ).toHaveLength(1)

    for (const target of [130, 140, 150]) {
      expect(own(target, byId)).toEqual([])
    }

    expect(own(190, "CTL-04 has another limit.")).toEqual([])
    expect(own(210, "CTL-04 has another limit.")).toHaveLength(1)
  })

  it("drops it when the Why was refused or names no variable", () => {
    expect(own(160, "")).toEqual([])
    expect(own(160, "CTL-05 stops at 151.")).toEqual([])
    expect(own(160, "CTL-05 is safe.")).toEqual([])
    expect(own(160, "P5 has another limit.")).toEqual([])
    expect(own(160, "CTL-99 has another limit.")).toEqual([])
  })

  it("drops it on a row that takes its limit from P5", () => {
    expect(
      keptOf(
        P72,
        line,
        note(
          NOT_LIMIT_OF_P5,
          "parameters",
          "PRM-05",
          "target",
          "TT-701",
          "CTL-05 has another limit."
        )
      )
    ).toEqual([])
  })
})

describe("a project that improves a process", () => {
  it("has both screens and says nothing about P5", () => {
    expect(warningsOn(P72, improved)).toEqual([])
    expect(
      keptOf(
        P72,
        improved,
        note(
          NOT_LIMIT_OF_P5,
          "parameters",
          "PRM-05",
          "target",
          "Flash Dryer Inlet Air Temp",
          "CTL-05 has another limit."
        )
      )
    ).toEqual([])
    expect(
      keptOf(
        P72,
        improved,
        note(PROTECTION_DOES_NOT_FIT, "safety", "SAF-04", "ppe", "Face shield")
      )
    ).toHaveLength(1)
    expect(materialOn(P72, improved).material.text).not.toContain("CTL-")
    expect(
      keptOf(
        P71,
        improved,
        note("vague_word", "steps", "TWI-03", "keyPoint", "trim dark eyes")
      )
    ).toHaveLength(1)
  })
})

describe("what is sent from 03G", () => {
  it("sends the instructions of this screen and no other", () => {
    const { text } = materialOn(P71, line).material

    expect(text).toContain("Set 90 s batch drum cycle; trim dark eyes")
    expect(text).toContain("[SOP Defined?] Yes")
    expect(text).not.toContain("<context>")
  })

  it("sends the settings with their results, and the limits and hazards of P5", () => {
    const { text } = materialOn(P72, line).material

    expect(text).toContain("[Allowed Range] 130 to 150 °C")
    expect(text).toContain("table: variables")
    expect(text).toContain("HAZ-06")
    expect(text).not.toMatch(/visualGuides|owner/i)
  })
})
