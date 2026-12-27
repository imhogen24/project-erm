import type { JsonObject } from "@imhogen/engine/db/schema"
import { withGivenIds } from "@imhogen/engine/records/kept-ids"
import { validateRecord } from "@imhogen/engine/records/validate"
import { describe, expect, it } from "vitest"
import { z } from "zod"

import "@/lib/tools"

import { liveValues } from "@/lib/live-values"
import { startingLimits } from "@/lib/project-limits"
import {
  GEMBA_AND_ISSUES,
  PROCESS_SEQUENCE,
  SCOPE_AND_SIPOC,
  STAKEHOLDER_REVIEW,
} from "@/lib/tool-id"
import {
  sampleGemba,
  sampleReview,
  sampleScope,
  sampleSequence,
} from "@/scripts/db/seed-process"
import { correctionsClosed } from "@/workbooks/03A/gate"

const rowsOf = z.array(z.record(z.string(), z.json()))

const records = {
  [SCOPE_AND_SIPOC]: withGivenIds(SCOPE_AND_SIPOC, undefined, sampleScope),
  [GEMBA_AND_ISSUES]: withGivenIds(GEMBA_AND_ISSUES, undefined, sampleGemba),
  [PROCESS_SEQUENCE]: withGivenIds(PROCESS_SEQUENCE, undefined, sampleSequence),
}

const review = withGivenIds(STAKEHOLDER_REVIEW, undefined, sampleReview)

const rows = rowsOf.parse(review.corrections)

const withCell = (row: number, cell: JsonObject): JsonObject => ({
  corrections: rows.with(row, { ...rows[row], ...cell }),
})

type Records = Record<string, JsonObject | undefined>

const without = (screen: keyof typeof records, table: string, id: string) => ({
  ...records,
  [screen]: {
    ...records[screen],
    [table]: rowsOf
      .parse(records[screen]![table])
      .filter((row) => row.id !== id),
  },
})

const check = (payload?: JsonObject, others: Records = records) =>
  correctionsClosed.run({
    records: { ...others, [STAKEHOLDER_REVIEW]: payload },
    limits: startingLimits,
  })

const shown = (payload: JsonObject, others: Records = records) =>
  liveValues(STAKEHOLDER_REVIEW, payload, {
    records: others,
    limits: startingLimits,
  })!

const baseline = (payload: JsonObject, others: Records = records) =>
  rowsOf.parse(shown(payload, others).baseline)

describe("CHK-04, the corrections", () => {
  it("passes once three count and none is open", () => {
    expect(check(review)).toEqual({ found: "3 of 3 closed" })
  })

  it("names those still open, five at most", () => {
    expect(check(withCell(1, { status: "Open" }))).toEqual({
      found: "2 of 3 closed",
      problem: "Still open: REV-02.",
    })

    const eight = Array.from({ length: 8 }, (_, index) => ({
      ...rows[0],
      id: `REV-0${index + 1}`,
      status: "Open",
    }))

    expect(check({ corrections: eight }).problem).toBe(
      "Still open: REV-01, REV-02, REV-03, REV-04, REV-05 and 3 more."
    )
  })

  it("fails with fewer than three that are complete", () => {
    const problem = "Only 2 of 3 corrections are complete."

    expect(check({ corrections: rows.slice(0, 2) })).toEqual({
      found: "2 of 2 closed",
      problem,
    })
    expect(check()).toMatchObject({
      problem: "Only 0 of 3 corrections are complete.",
    })

    const wrong: JsonObject[] = [
      { date: "2999-01-01" },
      { date: "" },
      { stakeholders: "" },
      { stakeholders: "STK-09" },
      { mapElement: "" },
      { mapElement: "STP-06, STP-99" },
      { correction: " " },
      { action: "" },
      { owner: "SUP" },
      { status: "" },
    ]

    for (const cell of wrong) {
      expect(check(withCell(1, cell)), JSON.stringify(cell)).toMatchObject({
        problem,
      })
    }
  })

  it("takes a step or a stage of the SIPOC, while its row is there and described", () => {
    expect(
      check(withCell(1, { mapElement: "STP-06, SIP-02" })).problem
    ).toBeUndefined()

    const problem = "Only 2 of 3 corrections are complete."

    expect(
      check(review, without(PROCESS_SEQUENCE, "steps", "STP-07"))
    ).toMatchObject({ problem })
    expect(
      check(review, without(SCOPE_AND_SIPOC, "stakeholders", "STK-03"))
    ).toMatchObject({ problem })

    const steps = rowsOf.parse(records[PROCESS_SEQUENCE]!.steps)

    expect(
      check(review, {
        ...records,
        [PROCESS_SEQUENCE]: {
          steps: steps.with(6, { ...steps[6], description: "" }),
        },
      })
    ).toMatchObject({ problem })
  })
})

describe("what stands under the corrections", () => {
  it("is their count and the baseline of the sheet", () => {
    expect(shown(review)).toEqual({
      correctionCount: "3",
      closedCount: "3",
      openCount: "0",
      baseline: [
        {
          outcome: "Boundaries: 4 of 4. SIPOC: 5 of 5",
          target: "4 boundaries, at least 5 stages",
          status: "Passed",
        },
        {
          outcome: "5 observations, 4 SOP deviations, 3 high-severity issues",
          target: "At least 3 observations and 3 issues",
          status: "Passed",
        },
        {
          outcome: "12 steps (VA 4, NVA 5), PCE 29.1%",
          target: "At least 8 steps, target PCE 35%",
          status: "Passed",
        },
        { outcome: "3 of 3 closed", target: "0 open", status: "Passed" },
      ],
    })
  })

  it("follows a correction that is opened again", () => {
    const opened = withCell(1, { status: "Open" })

    expect(shown(opened)).toMatchObject({ closedCount: "2", openCount: "1" })
    expect(baseline(opened).map(({ status }) => status)).toEqual([
      "Passed",
      "Passed",
      "Passed",
      "Failed",
    ])
  })

  it("says Failed for each screen whose check fails, and all four with nothing saved", () => {
    expect(
      baseline(review, without(GEMBA_AND_ISSUES, "observations", "OBS-01"))[1]
    ).toMatchObject({
      outcome: expect.stringMatching(/^4 observations/),
      status: "Passed",
    })
    expect(
      baseline(review, without(SCOPE_AND_SIPOC, "sipoc", "SIP-05"))[0]
    ).toMatchObject({ status: "Failed" })
    expect(
      baseline({}, {}).map(({ outcome, status }) => [outcome, status])
    ).toEqual([
      ["Boundaries: 0 of 4. SIPOC: 0 of 0", "Failed"],
      ["0 observations, 0 SOP deviations, 0 high-severity issues", "Failed"],
      ["0 steps (VA 0, NVA 0), PCE -", "Failed"],
      ["0 of 0 closed", "Failed"],
    ])
  })
})

describe("the corrections as a form", () => {
  const problems = (payload: JsonObject) => {
    const checked = validateRecord(STAKEHOLDER_REVIEW, payload, {
      forSubmit: true,
    })

    return checked.ok ? [] : checked.errors
  }

  it("take the sheet's sample, and need three rows and every cell", () => {
    expect(problems(sampleReview)).toEqual([])

    const sent = rowsOf.parse(sampleReview.corrections)

    expect(problems({ corrections: sent.slice(1) })).toEqual([
      { field: "corrections", message: "Add at least 3 rows." },
    ])

    for (const column of Object.keys(sent[0]!)) {
      expect(
        problems({ corrections: sent.with(0, { ...sent[0], [column]: "" }) }),
        column
      ).toEqual([expect.objectContaining({ row: 0, column })])
    }
  })

  it("refuse a date in the future, and a baseline somebody typed", () => {
    const sent = rowsOf.parse(sampleReview.corrections)

    expect(
      problems({
        corrections: sent.with(0, { ...sent[0], date: "2999-01-01" }),
      })
    ).toEqual([
      expect.objectContaining({
        column: "date",
        message: "The date can't be in the future",
      }),
    ])
    expect(
      problems({
        ...sampleReview,
        baseline: [{ dimension: "Mine", status: "Passed" }],
      })
    ).not.toEqual([])
  })
})
