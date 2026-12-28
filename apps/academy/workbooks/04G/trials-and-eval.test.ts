import type { JsonObject } from "@imhogen/engine/db/schema"
import { chartOf, legendOf } from "@imhogen/engine/fields/chart"
import {
  gridCellKey,
  itemGridOf,
  itemGridWorkedOf,
  workedKeyOf,
} from "@imhogen/engine/fields/item-grid"
import { withLive } from "@imhogen/engine/fields/with-live"
import { sectionsOf } from "@imhogen/engine/pdf/record-document"
import { renderRecord } from "@imhogen/engine/pdf/record-pdf"
import { withoutLastNumbers } from "@imhogen/engine/records/kept-ids"
import { gridSourcesFrom } from "@imhogen/engine/records/item-grids"
import { validateRecord } from "@imhogen/engine/records/validate"
import {
  brokenIdPicks,
  brokenInheritedLinks,
} from "@imhogen/engine/tools/registry"
import { describe, expect, it } from "vitest"

import { RETEST_FIRST } from "@/lib/change-orders"
import { NOT_RUN } from "@/lib/failed-tests"
import { tableOf } from "@/lib/gate"
import { gateOf } from "@/lib/gates"
import { liveValues } from "@/lib/live-values"
import {
  limitFieldsOf,
  limitOf,
  limitsOfRoute,
} from "@/lib/project-limits"
import { AT_LEAST } from "@/lib/spec-lists"
import {
  DOE_PLAN,
  POC_EVAL,
  PROOF_AND_BOUNDARY,
  TRIAL_LOG,
} from "@/lib/tool-id"
import { registeredTools } from "@/lib/tools"
import { typedProblems } from "@/lib/typed-problems"
import { doePlan } from "@/workbooks/04F/doe-plan"
import {
  EVAL,
  FAILED_EVAL,
  FAILED_TRIALS,
  INSPECTION,
  PROOF,
  proofWork as work,
  TRIALS,
} from "@/samples/proof"
import { withNumber, withoutRow, withRow } from "@/samples/test-data"

import { evalValues } from "./eval-summary"
import {
  evalProblems,
  MOST_TRL_MESSAGE,
  TRL_4_NEEDS_PASS,
  WHOLE_TRL_MESSAGE,
} from "./eval-values"
import { trialLog } from "./trial-log"
import {
  CRITICAL,
  inputsSet,
  MAJOR,
  MINOR,
  NOT_YET,
  readingsGrid,
  VALUE,
} from "./trial-tables"
import {
  failedPocTrials,
  NOT_CLEARED,
  notCheckedMessage,
  PICK_DATE,
  SAY_MODIFICATION,
  trialProblems,
  trialValues,
  TYPE_MEASURED,
  TYPE_SET,
} from "./trial-values"

type Given = Parameters<typeof work>[0]

const check = (id: string, given: Given = {}) => {
  const { found, problem } = gateOf("04G")
    .checks.find((each) => each.id === id)!
    .run(work(given))

  return [found, problem]
}

const withoutGridCell = (
  payload: JsonObject,
  field: string,
  itemId: string,
  rowId: string
): JsonObject => {
  const grid = itemGridOf(payload[field])
  const byRow = { ...grid.cells[itemId] }

  delete byRow[rowId]

  return {
    ...payload,
    [field]: { ...grid, cells: { ...grid.cells, [itemId]: byRow } },
  }
}

const withReading = (
  critId: string,
  trialId: string,
  value: number | undefined,
  trials = TRIALS
): JsonObject =>
  value === undefined
    ? withoutGridCell(trials, "readings", critId, trialId)
    : withNumber(trials, "readings", critId, trialId, value)

const withInput = (
  inputId: string,
  trialId: string,
  value: number | undefined,
  trials = TRIALS
): JsonObject =>
  value === undefined
    ? withoutGridCell(trials, "inputsSet", inputId, trialId)
    : withNumber(trials, "inputsSet", inputId, trialId, value)

describe("P7.4 and P7.5 definitions and samples", () => {
  it("pass registry link checks and validate both samples", () => {
    expect(brokenIdPicks(registeredTools)).toEqual([])
    expect(brokenInheritedLinks(registeredTools)).toEqual([])
    expect(
      validateRecord(TRIAL_LOG, withoutLastNumbers(TRIAL_LOG, TRIALS), {
        forSubmit: true,
      }).ok
    ).toBe(true)
    expect(
      validateRecord(POC_EVAL, withoutLastNumbers(POC_EVAL, EVAL), {
        forSubmit: true,
      }).ok
    ).toBe(true)
    expect(
      validateRecord(TRIAL_LOG, withoutLastNumbers(TRIAL_LOG, FAILED_TRIALS), {
        forSubmit: true,
      }).ok
    ).toBe(true)
    expect(
      validateRecord(POC_EVAL, withoutLastNumbers(POC_EVAL, FAILED_EVAL), {
        forSubmit: true,
      }).ok
    ).toBe(true)
  })
})

describe("P7.4 Trial Execution Log calculations and chart", () => {
  it("works out the sample results, average 139.62 and highest moisture 12.2", () => {
    const values = trialValues(TRIALS, work())

    expect(values).toMatchObject({
      clearance: "Cleared for trials",
      trialLock: "",
      passed: "6 of 6",
      failed: "0",
      notRun: "0",
      issuesClosed: "3 of 3",
      issuesOpen: "0",
      maxOpenIssues: "0",
    })

    expect(tableOf(values, "trials").map(({ result }) => result)).toEqual([
      "Pass",
      "Pass",
      "Pass",
      "Pass",
      "Pass",
      "Pass",
    ])

    const { foot } = itemGridWorkedOf(
      values[workedKeyOf({ key: readingsGrid.key })]
    )

    expect(foot.average!.items!["DEM-01"]![VALUE]).toBe("139.62")
    expect(foot.highest!.items!["DEM-02"]![VALUE]).toBe("12.2")
    expect(foot.lowest!.items!["DEM-02"]![VALUE]).toBe("11.5")
  })

  it("turns TRL-04 to Fail at 12.6, Pass at 12.5, and follows changed P7.1 limits", () => {
    const failed = trialValues(withReading("DEM-02", "TRL-04", 12.6), work())

    expect(tableOf(failed, "trials")[3]).toEqual({ result: "Fail" })
    expect(failed.passed).toBe("5 of 6")
    expect(failed.failed).toBe("1")

    const boundary = trialValues(withReading("DEM-02", "TRL-04", 12.5), work())

    expect(tableOf(boundary, "trials")[3]).toEqual({ result: "Pass" })
    expect(boundary.passed).toBe("6 of 6")

    const stricter = withRow(PROOF, "criteria", "DEM-02", { target: 11.7 })
    const afterChange = trialValues(TRIALS, work({ proof: stricter }))

    expect(tableOf(afterChange, "trials").map(({ result }) => result)).toEqual([
      "Fail",
      "Fail",
      "Pass",
      "Fail",
      "Fail",
      "Pass",
    ])
    expect(afterChange.passed).toBe("2 of 6")
  })

  it("draws two limit lines for DEM-01 and one for DEM-02 without Lowest allowed in the legend, and renders PDF", async () => {
    const chartField = trialLog.fields.find(
      (field) => field.key === "trialChart"
    )!

    if (chartField.type !== "diagram" || chartField.kind !== "chart") {
      throw new Error("missing chart field")
    }

    const drawFor = (payload: JsonObject, proof = PROOF) => {
      const merged = withLive(
        payload,
        liveValues(TRIAL_LOG, payload, work({ proof }))
      )

      return chartOf(trialLog.fields, chartField, merged)
    }

    // Default (empty pick) starts on first criterion (DEM-01: Between 135 and 145).
    const dem01 = drawFor({ ...TRIALS, chartCriterion: "" })

    expect(dem01.points).toHaveLength(6)
    expect(dem01.points[0]!.values.map((each) => each?.value)).toEqual([
      139.5, 135, 145,
    ])
    expect(legendOf(dem01).map(({ label }) => label)).toEqual([
      "Reading",
      "Lowest allowed",
      "Highest allowed",
    ])

    // DEM-02 (At most 12.5): only Highest allowed, no Lowest allowed in legend, colour index 2 kept.
    const dem02 = drawFor({
      ...TRIALS,
      chartCriterion: "DEM-02 Final HQCF Flour Moisture Content",
    })

    expect(dem02.points).toHaveLength(6)
    expect(dem02.points[0]!.values.map((each) => each?.value)).toEqual([
      11.8,
      undefined,
      12.5,
    ])
    expect(legendOf(dem02)).toEqual([
      { mark: "series", index: 0, as: "bars", label: "Reading" },
      { mark: "series", index: 2, as: "line", label: "Highest allowed" },
    ])

    // At least fills only Lowest allowed.
    const atLeastProof = withRow(PROOF, "criteria", "DEM-04", {
      comparison: AT_LEAST,
      target: 30,
    })

    const dem04 = drawFor(
      { ...TRIALS, chartCriterion: "DEM-04 Gasifier Tar & Flour Taint Check" },
      atLeastProof
    )

    expect(dem04.points).toHaveLength(1)
    expect(legendOf(dem04)).toEqual([
      { mark: "series", index: 0, as: "bars", label: "Reading" },
      { mark: "series", index: 1, as: "line", label: "Lowest allowed" },
    ])

    // Renders PDF cleanly for DEM-02, without Lowest allowed in its chart legend.
    const dem02Input = {
      ...TRIALS,
      chartCriterion: "DEM-02 Final HQCF Flour Moisture Content",
    }

    const pdfPayload = withLive(
      dem02Input,
      liveValues(TRIAL_LOG, dem02Input, work())
    )

    const sections = sectionsOf(trialLog, pdfPayload, new Map())

    const bytes = await renderRecord({
      title: "P7.4 Trial Execution Log",
      subject: "Bench Dryer",
      line: "Bench Dryer · IGA-2026-455",
      state: "Draft",
      facts: [],
      sections,
    })

    expect(bytes.byteLength).toBeGreaterThan(1000)
  })

  it("locks results and grids while an inspection of P7.3 is on Pending", () => {
    const pending = withRow(INSPECTION, "inspections", "INSP-03", {
      result: "Pending",
    })

    const values = trialValues(TRIALS, work({ inspection: pending }))

    expect(values.clearance).toBe(
      "Hold trial execution. Not cleared: INSP-03."
    )
    expect(values.trialLock).toBe(NOT_CLEARED)
  })

  it("reports every row and grid rule with its exact message", () => {
    // Missing reading on Run.
    const missingReading = withReading("DEM-01", "TRL-01", undefined)

    expect(trialProblems(missingReading, work())).toContainEqual({
      field: readingsGrid.key,
      row: 0,
      column: gridCellKey("DEM-01", VALUE),
      message: TYPE_MEASURED,
    })

    // Reading for a criterion the trial is not checked against.
    const extra = withReading("DEM-05", "TRL-04", 35)

    expect(trialProblems(extra, work())).toContainEqual({
      field: readingsGrid.key,
      row: 3,
      column: gridCellKey("DEM-05", VALUE),
      message: notCheckedMessage("TRL-04", "DEM-05"),
    })

    // Missing input on Run.
    const missingInput = withInput("INP-01", "TRL-02", undefined)

    expect(trialProblems(missingInput, work())).toContainEqual({
      field: inputsSet.key,
      row: 1,
      column: gridCellKey("INP-01", VALUE),
      message: TYPE_SET,
    })

    // Missing Trial Date on Run.
    const noDate = withRow(TRIALS, "trials", "TRL-01", { trialDate: "" })

    expect(trialProblems(noDate, work())).toContainEqual({
      field: "trials",
      row: 0,
      column: "trialDate",
      message: PICK_DATE,
    })

    // Out-of-calibration instrument on Trial Date (INS-03 calibrated 2026-10-01).
    const badDate = withRow(TRIALS, "trials", "TRL-01", {
      trialDate: "2026-09-30",
    })

    expect(trialProblems(badDate, work())).toContainEqual({
      field: "trials",
      row: 0,
      column: "trialDate",
      message: "INS-03 was not calibrated on this day.",
    })

    // Issue Closed with empty modification.
    const noMod = withRow(TRIALS, "issues", "ISS-P01", { modification: "" })

    expect(trialProblems(noMod, work())).toContainEqual({
      field: "issues",
      row: 0,
      column: "status",
      message: SAY_MODIFICATION,
    })

    // Issue Closed while its trial fails.
    const closedOnFail = withReading("DEM-02", "TRL-04", 13.1)

    expect(trialProblems(closedOnFail, work())).toContainEqual({
      field: "issues",
      row: 1,
      column: "status",
      message: RETEST_FIRST,
    })
  })

  it("shows missing readings and inputs in typedProblems even while grid columns are empty, and keeps Not yet and new P6.1 quiet", async () => {
    const shownTrialLog = {
      ...trialLog,
      fields: await gridSourcesFrom(trialLog.fields, async (id) =>
        id === PROOF_AND_BOUNDARY ? PROOF : {}
      ),
    }

    const trialIds = [
      "TRL-01",
      "TRL-02",
      "TRL-03",
      "TRL-04",
      "TRL-05",
      "TRL-06",
    ]

    // Empty DEM-01 column across every trial.
    let noDem01 = TRIALS

    for (const id of trialIds) {
      noDem01 = withReading("DEM-01", id, undefined, noDem01)
    }

    expect(
      typedProblems(TRIAL_LOG, noDem01, shownTrialLog, work())
    ).toContainEqual({
      field: readingsGrid.key,
      row: 0,
      column: gridCellKey("DEM-01", VALUE),
      message: TYPE_MEASURED,
    })

    // Empty INP-01 column across every trial.
    let noInp01 = TRIALS

    for (const id of trialIds) {
      noInp01 = withInput("INP-01", id, undefined, noInp01)
    }

    expect(
      typedProblems(TRIAL_LOG, noInp01, shownTrialLog, work())
    ).toContainEqual({
      field: inputsSet.key,
      row: 0,
      column: gridCellKey("INP-01", VALUE),
      message: TYPE_SET,
    })

    // Both grids wholly empty on Run trials.
    const emptyGrids: JsonObject = {
      ...TRIALS,
      readings: {},
      inputsSet: {},
    }

    const emptyProblems = typedProblems(
      TRIAL_LOG,
      emptyGrids,
      shownTrialLog,
      work()
    )

    expect(emptyProblems).toContainEqual({
      field: readingsGrid.key,
      row: 0,
      column: gridCellKey("DEM-01", VALUE),
      message: TYPE_MEASURED,
    })
    expect(emptyProblems).toContainEqual({
      field: inputsSet.key,
      row: 0,
      column: gridCellKey("INP-01", VALUE),
      message: TYPE_SET,
    })

    // A trial on Not yet shows no missing reading or input errors.
    const notYetOnly: JsonObject = {
      ...emptyGrids,
      trials: tableOf(TRIALS, "trials").map((row) => ({
        ...row,
        ran: NOT_YET,
        trialDate: "",
      })),
    }

    expect(
      typedProblems(TRIAL_LOG, notYetOnly, shownTrialLog, work()).filter(
        ({ field }) => field === readingsGrid.key || field === inputsSet.key
      )
    ).toEqual([])

    // 04F-P6.1 (whose levels grid also follows a table of its own screen) stays quiet when new.
    const newDoe: JsonObject = {
      factors: [{ id: "FAC-01" }, { id: "FAC-02" }, { id: "FAC-03" }],
      measures: [{ id: "MSR-01" }, { id: "MSR-02" }, { id: "MSR-03" }],
      hypotheses: [
        { id: "HYP-01" },
        { id: "HYP-02" },
        { id: "HYP-03" },
        { id: "HYP-04" },
      ],
      runs: [{ id: "RUN-01" }],
      levels: {},
    }

    expect(typedProblems(DOE_PLAN, newDoe, doePlan)).toEqual([])
  })

  it("classifies failed and not-run trials as Safety or Performance and formats needed/found", () => {
    // Performance Fail.
    expect(failedPocTrials(work({ trials: FAILED_TRIALS }).records)).toEqual([
      {
        id: "TRL-04",
        name: "Peak Feed +10% (38.5 kg/hr Wet Mash)",
        kind: "Performance",
        needed: "DEM-02: At most 12.5 % WB",
        found: "DEM-02: 13.1 % WB",
        screen: TRIAL_LOG,
      },
    ])

    // Marking missed criterion DEM-02 as Safety turns TRL-04 into Safety.
    const safetyDem02 = withRow(PROOF, "criteria", "DEM-02", { kind: "Safety" })

    expect(
      failedPocTrials(
        work({ proof: safetyDem02, trials: FAILED_TRIALS }).records
      )[0]!.kind
    ).toBe("Safety")

    // Marking a PASSED criterion (DEM-01) as Safety leaves TRL-04 as Performance.
    const safetyDem01 = withRow(PROOF, "criteria", "DEM-01", { kind: "Safety" })

    expect(
      failedPocTrials(
        work({ proof: safetyDem01, trials: FAILED_TRIALS }).records
      )[0]!.kind
    ).toBe("Performance")

    // Not run checked against Safety criterion -> Safety, no found, needed lists all checked criteria.
    const notRunTrial = withRow(TRIALS, "trials", "TRL-04", { ran: NOT_RUN })

    const failedNotRun = failedPocTrials(
      work({ proof: safetyDem01, trials: notRunTrial }).records
    )

    expect(failedNotRun).toEqual([
      {
        id: "TRL-04",
        name: "Peak Feed +10% (38.5 kg/hr Wet Mash)",
        kind: "Safety",
        needed:
          "DEM-01: Between 135 and 145 °C; DEM-02: At most 12.5 % WB; DEM-03: At most 4.2 MJ/kg H2O",
        screen: TRIAL_LOG,
      },
    ])
    expect("found" in failedNotRun[0]!).toBe(false)

    // Criterion with no kind counts as Safety.
    const noKind = withRow(PROOF, "criteria", "DEM-02", { kind: "" })

    expect(
      failedPocTrials(work({ proof: noKind, trials: FAILED_TRIALS }).records)[0]!
        .kind
    ).toBe("Safety")
  })
})

describe("P7.5 PoC Eval & RG-7", () => {
  it("shows average TRL 4.0, 5 of 5 at target and four summary lines on Passed", () => {
    const values = evalValues(EVAL, work())

    expect(values.averageTrl).toBe("4.0")
    expect(values.atTarget).toBe("5 of 5")
    expect(values.summary).toEqual([
      {
        outcome:
          "5 of 5 boundaries locked, creep flags 0, 5 of 5 criteria locked",
        target: expect.any(String),
        status: "Passed",
      },
      {
        outcome: "GHS 11,800 of GHS 12,500",
        target: expect.any(String),
        status: "Passed",
      },
      {
        outcome:
          "6 of 6 inspections cleared, 6 of 6 trials passed, open issues 0",
        target:
          "At least 6 inspections cleared, every trial passed (at least 5), at most 0 open issues",
        status: "Passed",
      },
      {
        outcome: "Average TRL 4.0, 5 of 5 at target",
        target: expect.any(String),
        status: "Passed",
      },
    ])

    const stricter = evalValues(
      EVAL,
      work({ minTrials: 8, maxOpenIssues: 2 })
    )

    expect(tableOf(stricter, "summary")[2]?.target).toBe(
      "At least 6 inspections cleared, every trial passed (at least 8), at most 2 open issues"
    )
  })

  it("refuses Achieved TRL 5, non-integer/zero TRL, and TRL 4 with a failed trial under Shown By", () => {
    const trl5 = withRow(EVAL, "evaluations", "EVL-01", { achievedTrl: 5 })

    expect(evalProblems(trl5, work())).toEqual([
      {
        field: "evaluations",
        row: 0,
        column: "achievedTrl",
        message: MOST_TRL_MESSAGE,
      },
    ])

    const trlZero = withRow(EVAL, "evaluations", "EVL-02", { achievedTrl: 0 })

    expect(evalProblems(trlZero, work())).toEqual([
      {
        field: "evaluations",
        row: 1,
        column: "achievedTrl",
        message: WHOLE_TRL_MESSAGE,
      },
    ])

    // EVL-04 has Shown By TRL-04 and Achieved TRL 4 while TRL-04 fails.
    expect(
      evalProblems(EVAL, work({ trials: FAILED_TRIALS })).map(
        ({ row, message }) => [row, message]
      )
    ).toEqual([
      [0, TRL_4_NEEDS_PASS],
      [1, TRL_4_NEEDS_PASS],
      [3, TRL_4_NEEDS_PASS],
    ])

    // Second sample has 0 errors, average 3.4, 2 of 5 at target.
    expect(
      evalProblems(FAILED_EVAL, work({ trials: FAILED_TRIALS }))
    ).toEqual([])

    const failedValues = evalValues(
      FAILED_EVAL,
      work({ trials: FAILED_TRIALS, evaluation: FAILED_EVAL })
    )

    expect(failedValues.averageTrl).toBe("3.4")
    expect(failedValues.atTarget).toBe("2 of 5")
    expect(
      tableOf(failedValues, "summary").map(({ status }) => status)
    ).toEqual(["Passed", "Passed", "Failed", "Failed"])
  })
})

describe("RG-7 checks CHK-07 to CHK-12 and new limits", () => {
  it("passes all 12 checks in the first sample and fails only CHK-08, CHK-10, CHK-12 in the second", () => {
    const gate = gateOf("04G")

    expect(gate.checks.map(({ id }) => id)).toEqual([
      "CHK-01",
      "CHK-02",
      "CHK-03",
      "CHK-04",
      "CHK-05",
      "CHK-06",
      "CHK-07",
      "CHK-08",
      "CHK-09",
      "CHK-10",
      "CHK-11",
      "CHK-12",
    ])
    expect(
      gate.checks.filter(({ mayStillFail }) => mayStillFail).map(({ id }) => id)
    ).toEqual(["CHK-08", "CHK-10", "CHK-12"])

    for (const c of gate.checks) {
      expect(c.run(work()).problem, c.id).toBeUndefined()
    }

    const failedIds = gate.checks
      .filter(
        (c) =>
          c.run(work({ trials: FAILED_TRIALS, evaluation: FAILED_EVAL }))
            .problem !== undefined
      )
      .map(({ id }) => id)

    expect(failedIds).toEqual(["CHK-08", "CHK-10", "CHK-12"])
  })

  it("enforces CHK-07 minimum trial runs and criterion coverage", () => {
    expect(check("CHK-07", { minTrials: 7 })[1]).toContain("Only 6 of 7 trials.")

    // Removing TRL-06 leaves DEM-04 and DEM-05 unchecked.
    const noTrl06 = withoutRow(TRIALS, "trials", "TRL-06")

    expect(check("CHK-07", { trials: noTrl06 })[1]).toContain(
      "Checked by no trial: DEM-04, DEM-05."
    )
  })

  it("enforces CHK-09 for Critical/Major/inspection issues and max_open_poc_issues", () => {
    // Open Critical issue fails CHK-09 even when its trial fails!
    const criticalOpen = withRow(FAILED_TRIALS, "issues", "ISS-P02", {
      impact: CRITICAL,
    })

    expect(check("CHK-09", { trials: criticalOpen })[1]).toContain(
      "Must be closed: ISS-P02."
    )

    // Open Minor issue on a subsystem (not waiting for a failed trial): fails at 0, passes at 2.
    const minorSubsystem = withRow(TRIALS, "issues", "ISS-P01", {
      links: "ARC-02",
      retested: "No",
      status: "Open",
      impact: MINOR,
    })

    expect(
      check("CHK-09", { trials: minorSubsystem, maxOpenIssues: 0 })[1]
    ).toContain("1 open, above the maximum of 0")
    expect(
      check("CHK-09", { trials: minorSubsystem, maxOpenIssues: 2 })[1]
    ).toBeUndefined()

    // Major issue on a subsystem fails even when maxOpenIssues is 2.
    const majorSubsystem = withRow(minorSubsystem, "issues", "ISS-P01", {
      impact: MAJOR,
    })

    expect(
      check("CHK-09", { trials: majorSubsystem, maxOpenIssues: 2 })[1]
    ).toContain("Must be closed: ISS-P01.")

    // Minor issue naming an inspection fails even when maxOpenIssues is 2.
    const inspIssue = withRow(minorSubsystem, "issues", "ISS-P01", {
      links: "INSP-01",
    })

    expect(
      check("CHK-09", { trials: inspIssue, maxOpenIssues: 2 })[1]
    ).toContain("Must be closed: ISS-P01.")
  })

  it("enforces CHK-10 requiring an issue for every Fail trial", () => {
    const noIssue = withoutRow(FAILED_TRIALS, "issues", "ISS-P02")

    expect(check("CHK-10", { trials: noIssue })[1]).toContain(
      "No issue for: TRL-04."
    )
  })

  it("enforces CHK-11 and CHK-12 with target_exit_trl", () => {
    const unverified = withRow(EVAL, "evaluations", "EVL-03", {
      verified: "No",
    })

    expect(check("CHK-11", { evaluation: unverified })[1]).toContain(
      "Not verified: EVL-03."
    )

    // Lowering target_exit_trl to 3 makes FAILED_EVAL pass CHK-12.
    expect(
      check("CHK-12", {
        trials: FAILED_TRIALS,
        evaluation: FAILED_EVAL,
        targetTrl: 3,
      })[1]
    ).toBeUndefined()
  })

  it("allows 0 for max_open_poc_issues and keeps refusing 0 for all other limits", () => {
    expect(
      limitsOfRoute("AC-RD").map(({ key }) => key)
    ).toEqual(
      expect.arrayContaining([
        "min_trial_runs",
        "max_open_poc_issues",
        "target_exit_trl",
      ])
    )
    expect(limitOf("max_open_poc_issues").startsOn).toBe(0)

    const ok = (key: string, value: string) =>
      limitFieldsOf(key).safeParse({ value, reason: "Agreed" }).success

    expect(ok("max_open_poc_issues", "0")).toBe(true)
    expect(ok("max_open_poc_issues", "2")).toBe(true)
    expect(ok("max_open_poc_issues", "10")).toBe(true)
    expect(ok("max_open_poc_issues", "11")).toBe(false)
    expect(ok("max_open_poc_issues", "1.5")).toBe(false)

    expect(ok("min_trial_runs", "3")).toBe(true)
    expect(ok("min_trial_runs", "50")).toBe(true)
    expect(ok("min_trial_runs", "2")).toBe(false)
    expect(ok("min_trial_runs", "0")).toBe(false)

    expect(ok("target_exit_trl", "3")).toBe(true)
    expect(ok("target_exit_trl", "4")).toBe(true)
    expect(ok("target_exit_trl", "2")).toBe(false)
    expect(ok("target_exit_trl", "5")).toBe(false)

    // Budgets and other limits still refuse 0.
    expect(ok("budget_cap", "0")).toBe(false)
    expect(ok("max_poc_budget", "0")).toBe(false)
  })
})
