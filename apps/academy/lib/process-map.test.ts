import type { JsonObject } from "@imhogen/engine/db/schema"
import { withGivenIds } from "@imhogen/engine/records/kept-ids"
import { describe, expect, it } from "vitest"
import { z } from "zod"

import "@/lib/tools"

import { liveValues } from "@/lib/live-values"
import { GEMBA_AND_ISSUES, SCOPE_AND_SIPOC } from "@/lib/tool-id"
import { sampleGemba, sampleScope } from "@/scripts/db/seed-process"
import {
  boundaryColumns,
  issueColumns,
  observationColumns,
  sipocColumns,
  stakeholderColumns,
} from "@/workbooks/03A/columns"
import { allGates } from "@/workbooks/gates"

import { gembaCounts, scopeTotals } from "./process-map"

const rowsOf = z.array(z.record(z.string(), z.json()))

// As they are saved, with the IDs the app gives.
const scope = withGivenIds(SCOPE_AND_SIPOC, undefined, sampleScope)

const gemba = withGivenIds(GEMBA_AND_ISSUES, undefined, sampleGemba)

const withRows = (
  payload: JsonObject,
  table: string,
  change: (rows: JsonObject[]) => JsonObject[]
): JsonObject => ({ ...payload, [table]: change(rowsOf.parse(payload[table])) })

const withCell = (
  payload: JsonObject,
  table: string,
  row: number,
  cell: JsonObject
) =>
  withRows(payload, table, (rows) => rows.with(row, { ...rows[row], ...cell }))

const onlyIds = (payload: JsonObject, table: string, count: number) =>
  withRows(payload, table, (rows) =>
    rows.slice(0, count).map(({ id }) => ({ id: id! }))
  )

const run = (id: string, records: Record<string, JsonObject | undefined>) =>
  allGates["03A"]!.checks.find((check) => check.id === id)!.run({
    records,
    limits: {
      budget_cap: null,
      max_dry_mass: null,
      min_safety_factor: null,
      min_believe_score: null,
      min_problems: null,
      min_stakeholders: null,
    },
  })

const locked = (payload?: JsonObject) =>
  run("CHK-01", { [SCOPE_AND_SIPOC]: payload })

const logged = (payload?: JsonObject) =>
  run("CHK-02", { [GEMBA_AND_ISSUES]: payload })

describe("when a row counts", () => {
  it("counts the sheet's five observations and five issues", () => {
    expect(gembaCounts(gemba)).toEqual({
      observations: 5,
      deviations: 4,
      issues: 5,
      highSeverity: 3,
    })
  })

  it("leaves OBS-03 out of every number without its finding", () => {
    expect(
      gembaCounts(withCell(gemba, "observations", 2, { finding: "" }))
    ).toMatchObject({ observations: 4, deviations: 3 })
  })

  it("counts no observation with only an ID", () => {
    expect(gembaCounts(onlyIds(gemba, "observations", 3))).toMatchObject({
      observations: 0,
      deviations: 0,
    })
  })

  it.each([
    ["observations", observationColumns, "observations"],
    ["issues", issueColumns, "issues"],
  ] as const)(
    "needs every required cell of the %s",
    (table, columns, count) => {
      const required = columns.filter((column) => column.required)

      expect(required).toHaveLength(columns.length - 1)

      for (const { key } of required) {
        for (const empty of ["", "  ", null]) {
          expect(
            gembaCounts(withCell(gemba, table, 0, { [key]: empty }))[count],
            key
          ).toBe(4)
        }
      }
    }
  )

  it("takes no answer that is not valid", () => {
    const wrong: JsonObject[] = [
      { date: "2999-01-01" },
      { date: "10 Dec 2026" },
      { shift: "Evening" },
      { method: "Guess" },
      { differs: "Maybe" },
    ]

    for (const cell of wrong) {
      expect(
        gembaCounts(withCell(gemba, "observations", 0, cell)).observations,
        JSON.stringify(cell)
      ).toBe(4)
    }

    expect(
      scopeTotals(withCell(scope, "boundaries", 0, { verifiedBy: "PL, SUP" }))
    ).toMatchObject({ boundariesConfirmed: "3 of 4" })
    expect(
      scopeTotals(withCell(scope, "boundaries", 0, { verifiedBy: "PL, TE" }))
    ).toMatchObject({ boundariesConfirmed: "4 of 4" })
  })
})

describe("confirmed, interviewed and verified", () => {
  const all = {
    boundariesConfirmed: "4 of 4",
    stakeholdersInterviewed: "5 of 5",
    stagesVerified: "5 of 5",
  }

  it("are all of the sheet's", () => {
    expect(scopeTotals(scope)).toEqual(all)
  })

  it("are 4 of 5 with SIP-04 on No, and 5 of 6 with a sixth, empty row", () => {
    expect(
      scopeTotals(withCell(scope, "sipoc", 3, { verified: "No" }))
    ).toEqual({ ...all, stagesVerified: "4 of 5" })
    expect(
      scopeTotals(
        withRows(scope, "sipoc", (rows) => [...rows, { verified: "No" }])
      )
    ).toEqual({ ...all, stagesVerified: "5 of 6" })
  })

  it("are 4 of 5 interviewed with STK-03 on Scheduled", () => {
    expect(
      scopeTotals(
        withCell(scope, "stakeholders", 2, { interviewed: "Scheduled" })
      )
    ).toEqual({ ...all, stakeholdersInterviewed: "4 of 5" })
  })

  it.each([
    ["boundaries", boundaryColumns, "boundariesConfirmed", "3 of 4"],
    ["stakeholders", stakeholderColumns, "stakeholdersInterviewed", "4 of 5"],
    ["sipoc", sipocColumns, "stagesVerified", "4 of 5"],
  ] as const)(
    "leave a row of the %s out while a required cell is empty",
    (table, columns, total, shown) => {
      for (const { key } of columns.filter((column) => column.required)) {
        expect(
          scopeTotals(withCell(scope, table, 0, { [key]: "" })),
          key
        ).toEqual({ ...all, [total]: shown })
      }
    }
  )

  it("do without the notes of a stakeholder", () => {
    expect(
      scopeTotals(withCell(scope, "stakeholders", 0, { notes: "" }))
    ).toEqual(all)
  })
})

describe("the counts under the tables", () => {
  it("are those of the checks, as they are typed", () => {
    expect(liveValues(SCOPE_AND_SIPOC, scope)).toEqual(scopeTotals(scope))
    expect(liveValues(GEMBA_AND_ISSUES, gemba)).toEqual({
      observationCount: "5",
      deviationCount: "4",
      issueCount: "5",
      highSeverityCount: "3",
    })
  })
})

describe("CHK-01, the boundary and SIPOC", () => {
  it("passes with the sheet's sample", () => {
    expect(locked(scope)).toEqual({
      found: "4 of 4 boundaries, 5 of 5 interviewed, 5 of 5 SIPOC stages",
    })
  })

  it("names what is not settled", () => {
    const pending = withCell(scope, "boundaries", 1, { status: "Pending" })

    const scheduled = withCell(pending, "stakeholders", 2, {
      interviewed: "Scheduled",
    })

    expect(locked(pending).problem).toBe("Not settled yet: BND-02.")
    expect(locked(withCell(scheduled, "sipoc", 3, { verified: "No" }))).toEqual(
      {
        found: "3 of 4 boundaries, 4 of 5 interviewed, 4 of 5 SIPOC stages",
        problem: "Not settled yet: BND-02, STK-03, SIP-04.",
      }
    )
  })

  it("names five at most, then how many more", () => {
    const open = withRows(scope, "sipoc", (rows) =>
      rows.map((row) => ({ ...row, verified: "No" }))
    )

    expect(locked(open).problem).toBe(
      "Not settled yet: SIP-01, SIP-02, SIP-03, SIP-04, SIP-05."
    )

    const more = withRows(open, "stakeholders", (rows) =>
      rows.map((row, index) =>
        index < 3 ? { ...row, interviewed: "No" } : row
      )
    )

    expect(locked(more).problem).toBe(
      "Not settled yet: STK-01, STK-02, STK-03, SIP-01, SIP-02 and 3 more."
    )
  })

  it("says how many rows there are when some are missing", () => {
    const four = (table: string) => (payload: JsonObject) =>
      withRows(payload, table, (rows) => rows.slice(0, 4))

    expect(locked(four("stakeholders")(scope))).toEqual({
      found: "4 of 4 boundaries, 4 of 4 interviewed, 5 of 5 SIPOC stages",
      problem: "4 of 5 stakeholders.",
    })
    expect(
      locked(
        withCell(four("sipoc")(four("stakeholders")(scope)), "boundaries", 1, {
          status: "Pending",
        })
      ).problem
    ).toBe("Not settled yet: BND-02. 4 of 5 stakeholders. 4 of 5 SIPOC stages.")
  })

  it("fails before the screen is started", () => {
    expect(locked()).toEqual({
      found: "0 of 4 boundaries, 0 of 0 interviewed, 0 of 0 SIPOC stages",
      problem:
        "Not settled yet: BND-01, BND-02, BND-03, BND-04. 0 of 5 stakeholders. 0 of 5 SIPOC stages.",
    })
  })
})

describe("CHK-02, the floor", () => {
  it("passes with the sheet's sample, and with three of each", () => {
    expect(logged(gemba)).toEqual({ found: "5 observations, 5 issues" })

    const three = (payload: JsonObject, table: string) =>
      withRows(payload, table, (rows) => rows.slice(0, 3))

    expect(logged(three(three(gemba, "observations"), "issues"))).toEqual({
      found: "3 observations, 3 issues",
    })
  })

  it("says how many are complete when fewer than three are", () => {
    const two = withRows(gemba, "observations", (rows) =>
      rows.map((row, index) => (index < 2 ? row : { ...row, witness: "" }))
    )

    expect(logged(two)).toEqual({
      found: "2 observations, 5 issues",
      problem: "Only 2 of 3 observations are complete.",
    })
    expect(
      logged(
        withRows(two, "issues", (rows) =>
          rows.map((row, index) => (index < 1 ? row : { ...row, impact: "" }))
        )
      )
    ).toEqual({
      found: "2 observations, 1 issue",
      problem:
        "Only 2 of 3 observations are complete. Only 1 of 3 issues are complete.",
    })
  })
})

describe("rows with an ID and nothing else", () => {
  it("pass no check", () => {
    const bare = ["stakeholders", "sipoc"].reduce(
      (payload, table) => onlyIds(payload, table, 5),
      withRows(scope, "boundaries", (rows) =>
        rows.map(({ id }) => ({ id: id! }))
      )
    )

    expect(locked(bare)).toMatchObject({
      found: "0 of 4 boundaries, 0 of 5 interviewed, 0 of 5 SIPOC stages",
      problem: expect.stringContaining("and 9 more"),
    })
    expect(
      logged(onlyIds(onlyIds(gemba, "observations", 5), "issues", 5))
    ).toEqual({
      found: "0 observations, 0 issues",
      problem:
        "Only 0 of 3 observations are complete. Only 0 of 3 issues are complete.",
    })
  })
})
