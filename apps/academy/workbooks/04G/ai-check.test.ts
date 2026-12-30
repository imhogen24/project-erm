import { describe, expect, it } from "vitest"

import type { JsonObject } from "@/db/schema"
import { screenAiCheckOf } from "@/lib/ai-checks"
import { isNoteActive } from "@/lib/ai-suggestions-shown"
import { tableOf } from "@/lib/gate"
import {
  POC_EVAL,
  PRE_TRIAL,
  PROOF_AND_BOUNDARY,
  RIG_AND_BOM,
  TRIAL_LOG,
} from "@/lib/tool-id"
import { FAILED_TRIALS, PROOF, proofWork, TRIALS } from "@/samples/proof"
import { withNumber, withRow } from "@/samples/test-data"
import { fullPlantProof } from "@/scripts/db/samples/rdp-495"
import {
  changesEverywhere,
  noteAt,
  rulesOn,
  savedAs,
} from "@/server/ai-check/testing-rules"

import {
  DOES_NOT_FIX_CAUSE,
  ISSUE_STILL_OPEN,
  MORE_THAN_A_RIG,
  SWITCH_OFF,
  TRIAL_FAILED,
} from "./ai-check"
import { gate } from "./gate"

type Given = NonNullable<Parameters<typeof proofWork>[0]>

// The records of the whole phase, each a screen that was filled in.
const on = (toolId: string, given: Given = {}) =>
  rulesOn(
    toolId,
    Object.fromEntries(
      Object.entries(proofWork(given).records).flatMap(([id, values]) =>
        values ? [[id, values] as const] : []
      )
    )
  )

const onTrials = (trials: JsonObject, given: Given = {}) =>
  on(TRIAL_LOG, { trials, ...given })

const run = (id: string, given: Given) =>
  gate.checks.find((each) => each.id === id)!.run(proofWork(given))

const moisture = (value: number, trials = FAILED_TRIALS) =>
  withNumber(trials, "readings", "DEM-02", "TRL-04", value)

describe("which screens of 04G have the helper", () => {
  it("is on the proof and the trials only", () => {
    expect(screenAiCheckOf(PROOF_AND_BOUNDARY)?.rule.sentText).toBeDefined()
    expect(screenAiCheckOf(TRIAL_LOG)?.rule.sentText).toBeDefined()

    for (const toolId of [RIG_AND_BOM, PRE_TRIAL, POC_EVAL]) {
      expect(screenAiCheckOf(toolId)).toBeUndefined()
    }
  })
})

describe("P7.4, a failed trial", () => {
  it("says what was read and the limit, at the cell of the grid", () => {
    expect(onTrials(TRIALS).warnings).toEqual([])
    expect(onTrials(FAILED_TRIALS).warnings).toEqual([
      {
        kind: TRIAL_FAILED,
        place: {
          type: "gridCell",
          field: "readings",
          itemId: "DEM-02",
          rowId: "TRL-04",
          column: "value",
        },
        key: "TRL-04 DEM-02",
        sentence: "TRL-04 does not meet DEM-02: 13.1 % WB, at most 12.5.",
      },
      {
        kind: ISSUE_STILL_OPEN,
        place: {
          type: "rowCell",
          field: "issues",
          rowId: "ISS-P02",
          column: "status",
        },
        key: "ISS-P02",
        sentence: "ISS-P02 is open.",
      },
    ])
    expect(onTrials(moisture(12.4)).said(TRIAL_FAILED)).toEqual([])
    expect(onTrials(moisture(12.5)).said(TRIAL_FAILED)).toEqual([])
  })

  it("has one for each criterion a trial misses, and none of a trial that did not run", () => {
    const two = withNumber(FAILED_TRIALS, "readings", "DEM-01", "TRL-04", 150)

    expect(onTrials(two).said(TRIAL_FAILED)).toEqual([
      "TRL-04 does not meet DEM-01: 150 °C, between 135 and 145.",
      "TRL-04 does not meet DEM-02: 13.1 % WB, at most 12.5.",
    ])
    expect(
      onTrials(withRow(two, "trials", "TRL-04", { ran: "Not run" })).said(
        TRIAL_FAILED
      )
    ).toEqual([])
  })

  it("agrees with CHK-08", () => {
    for (const trials of [TRIALS, FAILED_TRIALS, moisture(12.5)]) {
      const { problem = "" } = run("CHK-08", { trials })

      expect(problem.includes("TRL-04")).toBe(
        onTrials(trials).said(TRIAL_FAILED).length > 0
      )
    }
  })

  it("wants no advice of the AI for a safety criterion, or one with no kind", () => {
    const { warnings } = onTrials(FAILED_TRIALS)

    expect(warnings.some(({ noAiAdvice }) => noAiAdvice)).toBe(false)

    for (const kind of ["Safety", null]) {
      const rules = onTrials(FAILED_TRIALS, {
        proof: withRow(PROOF, "criteria", "DEM-02", { kind }),
      })

      expect(rules.warnings[0]).toMatchObject({
        advice: SWITCH_OFF,
        noAiAdvice: true,
      })
      // Not even its sentence is sent.
      expect(rules.text).not.toContain("does not meet DEM-02")
    }
  })
})

describe("P7.4, an open issue", () => {
  const issue = (cells: JsonObject) =>
    onTrials(withRow(FAILED_TRIALS, "issues", "ISS-P02", cells)).warnings.find(
      ({ kind }) => kind === ISSUE_STILL_OPEN
    )

  it("wants no advice of the AI when it is Critical or names an inspection", () => {
    expect(issue({ impact: "Minor" })).not.toHaveProperty("noAiAdvice")

    const dangerous: JsonObject[] = [
      { impact: "Critical" },
      { links: "TRL-04, INSP-01" },
      // Nobody said yet how bad it is.
      { impact: "" },
      // No longer on P7.3.
      { links: "TRL-04, INSP-99" },
    ]

    for (const cells of dangerous) {
      expect(issue(cells)).toMatchObject({
        advice: SWITCH_OFF,
        noAiAdvice: true,
      })
    }
  })

  it("counts the issues that CHK-09 counts", () => {
    for (const trials of [TRIALS, FAILED_TRIALS]) {
      const { problem = "" } = run("CHK-09", {
        trials: withRow(trials, "issues", "ISS-P02", { impact: "Critical" }),
      })

      expect(problem.includes("ISS-P02")).toBe(
        onTrials(trials).said(ISSUE_STILL_OPEN).length > 0
      )
    }
  })

  it("leaves out a row nobody has written in", () => {
    const empty = {
      ...TRIALS,
      issues: [{ id: "ISS-P09" }],
    }

    expect(onTrials(empty).warnings).toEqual([])
  })
})

describe("P7.4, the notes of the AI", () => {
  it("keeps a change that does not fix the cause, at that cell only", () => {
    const note = (cell: string) =>
      noteAt(DOES_NOT_FIX_CAUSE, ["issues", "ISS-P01", cell], {
        quote: "Added calibrated 3-notch quadrant stop",
        why: "This is harmless.",
      })

    expect(onTrials(TRIALS).leftOf([note("modification")])).toMatchObject([
      {
        mode: "note",
        reason: "This change does not deal with the issue.",
        held: {
          observed: "Manual primary air damper lagged 45 s during cloud drop",
        },
      },
    ])
    expect(onTrials(TRIALS).leftOf([note("observed")])).toEqual([])
  })

  it("never lets the AI say what to do about an issue that could hurt somebody", () => {
    const reasonWith = (cells: JsonObject) =>
      onTrials(withRow(TRIALS, "issues", "ISS-P01", cells)).leftOf([
        noteAt(DOES_NOT_FIX_CAUSE, ["issues", "ISS-P01", "modification"], {
          quote: "Added calibrated 3-notch quadrant stop",
          why: "Repair the guard while it runs.",
        }),
      ])[0]?.reason

    expect(reasonWith({ impact: "Minor", links: "TRL-04" })).toBe(
      "Repair the guard while it runs."
    )

    const dangerous: JsonObject[] = [
      { impact: "Critical" },
      { impact: "Minor", links: "INSP-01" },
    ]

    for (const cells of dangerous) {
      expect(reasonWith(cells)).toBe(
        "This change does not deal with the issue."
      )
    }
  })

  it("lets a note go once the impact of its issue changes", () => {
    const minor = withRow(TRIALS, "issues", "ISS-P01", { impact: "Minor" })

    const [note] = onTrials(minor).leftOf([
      noteAt(DOES_NOT_FIX_CAUSE, ["issues", "ISS-P01", "modification"], {
        quote: "Added calibrated 3-notch quadrant stop",
        why: "The stop does not act on the damper.",
      }),
    ])

    const place = {
      type: "rowCell",
      field: "issues",
      rowId: "ISS-P01",
      column: "modification",
    } as const

    const isActive = (trials: JsonObject) =>
      isNoteActive(
        { place, held: note!.held },
        tableOf(trials, "issues").find(({ id }) => id === "ISS-P01")
      )

    expect(isActive(minor)).toBe(true)
    expect(
      isActive(withRow(minor, "issues", "ISS-P01", { impact: "Critical" }))
    ).toBe(false)
  })

  it("sends the trials, results and issues, no owner, and changes no cell", () => {
    const rules = onTrials({
      ...withRow(FAILED_TRIALS, "issues", "ISS-P01", { owner: "SECRET" }),
      // Of P7.3, which is not sent.
      inspector: "SECRET",
    })

    for (const sent of [
      "Peak Feed +10% (38.5 kg/hr Wet Mash)",
      "[Criteria Met?] Fail",
      "Slight wet-mash bridging",
      "Final HQCF Flour Moisture",
    ]) {
      expect(rules.text).toContain(sent)
    }

    expect(rules.text).not.toMatch(/SECRET|owner|inspector/i)

    for (const each of rules.leftOf(changesEverywhere(rules))) {
      expect(each).toMatchObject({ mode: "note", cells: {} })
    }
  })
})

describe("P7.1, more than a rig can prove", () => {
  const loose = savedAs(PROOF_AND_BOUNDARY, fullPlantProof)

  const onProof = (proof: JsonObject) => on(PROOF_AND_BOUNDARY, { proof })

  const note = noteAt(MORE_THAN_A_RIG, ["boundaries", "BND-P02", "proves"], {
    quote: "Run the full plant",
  })

  const yes = withRow(loose, "boundaries", "BND-P02", { creep: "Yes" })

  it("keeps it while Scope Creep? is No, and drops it on Yes", () => {
    expect(onProof(loose).leftOf([note])).toMatchObject([
      {
        mode: "note",
        held: { creep: "No" },
        reason:
          "This belongs to the design after this project. Prove only the principle here.",
      },
    ])
    expect(onProof(yes).leftOf([note])).toEqual([])
  })

  it("answers without a key with one note for each text with full plant", () => {
    const practice = (proof: JsonObject) => {
      const rules = onProof(proof)

      return rules
        .leftOf(rules.rule.practice!(rules.sent))
        .map(({ rowId, quote }) => [rowId, quote])
    }

    expect(practice(loose)).toEqual([["BND-P02", "full plant"]])
    // What it leaves out is no text about what it must prove.
    expect(practice(PROOF)).toEqual([])
    expect(practice(yes)).toEqual([])
    expect(
      practice(
        withRow(loose, "boundaries", "BND-P04", {
          proves: "Feed a FULL  PLANT",
        })
      )
    ).toEqual([
      ["BND-P02", "full plant"],
      ["BND-P04", expect.stringMatching(/^FULL\s+PLANT$/)],
    ])
  })

  it("sends every column, and changes no cell", () => {
    const rules = onProof(loose)

    for (const sent of [
      "Run the full plant at 1,000 kg/hr for a week",
      "ASME pressure vessel stamping",
      "Final HQCF Flour Moisture",
      "Performance",
    ]) {
      expect(rules.text).toContain(sent)
    }

    for (const each of rules.leftOf(changesEverywhere(rules))) {
      expect(each).toMatchObject({ mode: "note", cells: {} })
    }
  })
})
