import "@/lib/tools"

import type { JsonObject } from "@imhogen/engine/db/schema"
import { describe, expect, it } from "vitest"

import type { Workbook } from "@/db/workbook-list"
import { tableOf, type ApprovedPhaseWork } from "@/lib/gate"
import {
  BEING_CHANGED,
  CHANGE_TO_CHECK,
  FAIL,
  NONE,
  PARITY_NOT_VERIFIED,
  PASS,
  PENDING,
  REPAIR_LINK_FIRST,
  SAY_WHAT_MUST_BE_DONE,
  VERIFIED,
  VERIFIED_THESIS_ONLY,
} from "@/lib/phase-audit"
import { startingLimits } from "@/lib/project-limits"
import {
  AUDITS,
  NOT_NEEDED,
  passingResearchAnswers,
  phaseIndexOf,
  RESEARCH_AGREES,
  researchAuditsOf,
  researchParityApprovedScreens,
  researchParityChecks,
  researchParityProblems,
  researchParityUses,
  researchParityValues,
  SKIPPED,
} from "@/lib/research-parity"
import {
  ANALYSIS_AND_NCR,
  CRITERIA_AND_WEIGHTS,
  DOE_PLAN,
  EVIDENCE_AND_PRIOR_ART,
  INSTRUMENT_LOG,
  INVESTIGATION_PLAN,
  PRE_TEST,
  PRE_TRIAL,
  PROBLEM_FILTER,
  PROOF_AND_BOUNDARY,
  REQS_AND_CONSTRAINTS,
  RESEARCH_AIMS,
  RESEARCH_PARITY,
  SEARCH_STRATEGY,
  SOURCE_SCREENING,
  SUBSYSTEMS_AND_TRL,
  TECH_REGISTRY,
} from "@/lib/tool-id"
import { closedWork, withRows, type Approved } from "@/workbooks/04H/testing"

const work = closedWork()

const without = (from: Approved, tool: string, table: string, id: string) =>
  withRows(from, tool, table, (rows) => rows.filter((row) => row.id !== id))

const withCells = (
  from: Approved,
  tool: string,
  table: string,
  id: string,
  cells: JsonObject
) =>
  withRows(from, tool, table, (rows) =>
    rows.map((row) => (row.id === id ? { ...row, ...cells } : row))
  )

const withPhase = (
  from: Approved,
  workbook: Workbook,
  standing: Partial<ApprovedPhaseWork>
): Approved => ({
  ...from,
  phases: from.phases.map((phase) =>
    phase.workbook === workbook ? { ...phase, ...standing } : phase
  ),
})

const DISPROVED = {
  by: "P6",
  result: "Tests disprove the idea",
  why: "It is the core of the idea.",
}

const skipping = (
  from: Approved,
  workbooks: readonly Workbook[],
  skipped: ApprovedPhaseWork["skipped"] = DISPROVED
) =>
  workbooks.reduce(
    (now, workbook) =>
      withPhase(now, workbook, {
        skipped,
        state: "skipped",
        version: undefined,
      }),
    from
  )

const audit = (approved: Approved, id: string, values?: JsonObject) => {
  const found = researchAuditsOf(values, approved).find(
    (each) => each.id === id
  )!

  if (!found.isNeeded) {
    throw new Error(`${id} is not needed`)
  }

  return found
}

const answers = (id: string, cells: JsonObject): JsonObject => ({
  audits: AUDITS.map(({ row }) => ({ ...row, ...(row.id === id && cells) })),
})

const textOf = (row: JsonObject | undefined, key: string) =>
  String(row?.[key] ?? "")

const rowOf = (tool: string, table: string, id: string) =>
  tableOf(work.records[tool], table).find((row) => row.id === id)

describe("the phase index", () => {
  it("has the seven phases of the route with their gates", () => {
    expect(phaseIndexOf(work).map(({ short }) => short)).toEqual([
      "P1",
      "P2",
      "P3",
      "P4",
      "P5",
      "P6",
      "P7",
    ])
    expect(researchParityValues({}, { approvedWork: work })).toMatchObject({
      phasesVerified: "7 of 7",
      phasesSkipped: "0",
    })
  })

  it.each([
    ["approved", { state: "approved" }, VERIFIED, false],
    [
      "approved with a thesis-only pass",
      { state: "approved_thesis_only", isThesisOnly: true },
      VERIFIED_THESIS_ONLY,
      false,
    ],
    [
      "approved with an open mark",
      { state: "approved", hasOpenMark: true },
      CHANGE_TO_CHECK,
      true,
    ],
    [
      "passed for the thesis only with an open mark",
      { state: "approved_thesis_only", isThesisOnly: true, hasOpenMark: true },
      CHANGE_TO_CHECK,
      true,
    ],
    ["open for a change", { state: "open" }, BEING_CHANGED, true],
    [
      "in review for a change",
      { state: "in_review", hasOpenMark: true },
      BEING_CHANGED,
      true,
    ],
    [
      "skipped",
      { state: "skipped", skipped: DISPROVED, hasOpenMark: true },
      SKIPPED,
      false,
    ],
  ] as const)(
    "shows a phase that is %s",
    (_what, standing, status, missing) => {
      expect(phaseIndexOf(withPhase(work, "04G", standing))[6]).toMatchObject({
        status,
        isMissing: missing,
      })
    }
  )

  it("says why a phase was skipped, and - for any other", () => {
    const index = phaseIndexOf(
      skipping(work, ["04F", "04G"], {
        by: "P5",
        result: "The idea is not feasible",
        why: "The payback is longer than the machine lasts.",
      })
    )

    expect(index.map(({ whySkipped }) => whySkipped)).toEqual([
      ...Array.from({ length: 5 }, () => "-"),
      "P5: The idea is not feasible. The payback is longer than the machine lasts.",
      "P5: The idea is not feasible. The payback is longer than the machine lasts.",
    ])
    expect(index[6]!.version).toBe("-")
  })
})

describe("what is needed", () => {
  it.each([
    ["nothing", [], []],
    ["P7", ["04G"], ["QA-04"]],
    ["P6 and P7", ["04F", "04G"], ["QA-03", "QA-04"]],
  ] as const)("with %s skipped", (_what, skipped, notNeeded) => {
    const approvedWork = skipping(work, skipped)

    expect(
      researchAuditsOf(undefined, approvedWork)
        .filter(({ isNeeded }) => !isNeeded)
        .map(({ id }) => id)
    ).toEqual(notNeeded)

    const shown = tableOf(researchParityValues({}, { approvedWork }), "audits")

    for (const [index, { row }] of AUDITS.entries()) {
      expect(shown[index]!.needed).toBe(
        notNeeded.some((id) => id === row.id) ? NOT_NEEDED : "Yes"
      )
    }
  })

  it("asks nothing of a row that is not needed, whatever was sent for it", () => {
    const approvedWork = skipping(work, ["04G"])
    const sent = answers("QA-04", { check: FAIL })

    expect(researchParityProblems(sent, { approvedWork })).toEqual([])
    expect(
      tableOf(researchParityValues(sent, { approvedWork }), "audits")[3]
    ).toEqual({
      needed: NOT_NEEDED,
      brokenLinks: "-",
      openPoints: "-",
      result: NOT_NEEDED,
    })
  })
})

const NEW_CERTIFICATE = { certificate: "CAL-NEW-1" }

describe("broken links", () => {
  it("are none in the sample", () => {
    for (const { row } of AUDITS) {
      expect(audit(work, row.id)).toMatchObject({
        brokenCount: 0,
        brokenLinks: NONE,
      })
    }
  })

  // Each place that names something of an earlier phase, told to name one more thing that
  // is not there.
  it.each([
    ["QA-01", INVESTIGATION_PLAN, "objectives", "answers", "RQ-90"],
    ["QA-01", INVESTIGATION_PLAN, "objectives", "answers", "GAP-90"],
    ["QA-01", SEARCH_STRATEGY, "reviews", "answers", "RQ-90"],
    ["QA-01", SEARCH_STRATEGY, "reviews", "answers", "OBJ-90"],
    ["QA-01", SOURCE_SCREENING, "sources", "questions", "RQ-90"],
    ["QA-01", EVIDENCE_AND_PRIOR_ART, "evidence", "questions", "RQ-90"],
    ["QA-02", REQS_AND_CONSTRAINTS, "requirements", "upstream", "OBJ-90"],
    ["QA-02", REQS_AND_CONSTRAINTS, "requirements", "upstream", "EVD-90"],
    ["QA-02", REQS_AND_CONSTRAINTS, "requirements", "upstream", "BND-90"],
    ["QA-02", REQS_AND_CONSTRAINTS, "requirements", "upstream", "CRT-90"],
    ["QA-02", REQS_AND_CONSTRAINTS, "approaches", "option", "ALT-90"],
    ["QA-03", DOE_PLAN, "hypotheses", "upstream", "RQ-90"],
    ["QA-03", DOE_PLAN, "hypotheses", "upstream", "GAP-F90"],
    ["QA-03", PRE_TEST, "checks", "instruments", "INS-90"],
    ["QA-03", ANALYSIS_AND_NCR, "ncrs", "affected", "INS-90"],
    ["QA-04", PROOF_AND_BOUNDARY, "criteria", "refs", "GAP-F90"],
    ["QA-04", PROOF_AND_BOUNDARY, "criteria", "refs", "EXP-90"],
    ["QA-04", PRE_TRIAL, "inspections", "instruments", "INS-90"],
  ])("%s: %s %s.%s names %s", (id, tool, table, column, gone) => {
    const first = tableOf(work.records[tool], table)[0]!
    const holder = textOf(first, "id")
    const kept = column === "option" ? "" : textOf(first, column)

    const changed = withCells(work, tool, table, holder, {
      [column]: [kept, gone].filter(Boolean).join(", "),
    })

    expect(audit(changed, id)).toMatchObject({
      brokenCount: 1,
      brokenLinks: `Gone: ${gone}, named by ${holder}.`,
      result: FAIL,
    })
  })

  it.each([
    ["QA-01", RESEARCH_AIMS, "questions", "RQ-01"],
    ["QA-01", RESEARCH_AIMS, "objectives", "OBJ-01"],
    ["QA-02", CRITERIA_AND_WEIGHTS, "criteria", "CRT-02"],
    ["QA-02", TECH_REGISTRY, "alternatives", "ALT-03"],
    ["QA-04", SUBSYSTEMS_AND_TRL, "gaps", "GAP-F01"],
    ["QA-04", DOE_PLAN, "hypotheses", "EXP-01"],
    ["QA-04", INSTRUMENT_LOG, "instruments", "INS-01"],
  ])(
    "%s says who still names a removed row of %s %s",
    (id, tool, table, row) => {
      expect(rowOf(tool, table, row)).toBeDefined()

      const found = audit(without(work, tool, table, row), id)

      expect(found.brokenLinks).toContain(`Gone: ${row}, named by `)
      expect(found.brokenCount).toBeGreaterThan(0)
    }
  )

  it("say that the certificate of an instrument changed since P6 and P7 copied it", () => {
    const changed = withCells(
      work,
      INSTRUMENT_LOG,
      "instruments",
      "INS-03",
      NEW_CERTIFICATE
    )

    expect(audit(changed, "QA-03").brokenLinks).toBe("Changed since: INS-03.")

    const others: JsonObject[] = [{ lastCal: "2026-01-01" }, { interval: 17 }]

    for (const cells of others) {
      expect(
        audit(
          withCells(work, INSTRUMENT_LOG, "instruments", "INS-03", cells),
          "QA-03"
        ).brokenLinks
      ).toBe("Changed since: INS-03.")
    }

    const inspection = tableOf(work.records[PRE_TRIAL], "inspections").find(
      (row) => textOf(row, "instruments").includes("INS-")
    )!

    const [used] = textOf(inspection, "instruments").split(", ")

    expect(
      audit(
        withCells(work, INSTRUMENT_LOG, "instruments", used!, NEW_CERTIFICATE),
        "QA-04"
      ).brokenLinks
    ).toBe(`Changed since: ${used}.`)

    // One that no inspection names says nothing of P7.
    const unused = withRows(changed, PRE_TRIAL, "inspections", (rows) =>
      rows.map((row) => ({ ...row, instruments: "" }))
    )

    expect(audit(unused, "QA-04").brokenLinks).toBe(NONE)
  })

  it("does not take a new name, or a number that differs after the last decimal, for a change", () => {
    const { interval } = rowOf(INSTRUMENT_LOG, "instruments", "INS-03")!

    expect(
      audit(
        withCells(work, INSTRUMENT_LOG, "instruments", "INS-03", {
          name: "Another name",
          interval: Number(interval) + 1e-12,
        }),
        "QA-03"
      ).brokenLinks
    ).toBe(NONE)
  })

  it("names five at most, then how many more", () => {
    const [first] = tableOf(work.records[SOURCE_SCREENING], "sources")

    const changed = withCells(
      work,
      SOURCE_SCREENING,
      "sources",
      textOf(first, "id"),
      { questions: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `RQ-8${n}`).join(", ") }
    )

    const found = audit(changed, "QA-01")

    expect(found.brokenCount).toBe(8)
    expect(found.brokenLinks).toMatch(/RQ-85, named by \S+ and 3 more\.$/)
  })

  it("compares nothing with a screen that has no answers", () => {
    const records = {
      ...work.records,
      [RESEARCH_AIMS]: undefined,
      [PROBLEM_FILTER]: undefined,
      [INSTRUMENT_LOG]: undefined,
      [PROOF_AND_BOUNDARY]: undefined,
    }

    for (const { row } of AUDITS) {
      expect(audit({ ...work, records }, row.id)).toMatchObject({
        brokenLinks: NONE,
        openPoints: NONE,
      })
    }
  })
})

describe("open points", () => {
  it("are a question that none of the four names, all of them by name", () => {
    const more = ["RQ-81", "RQ-82", "RQ-83", "RQ-84", "RQ-85", "RQ-86"]

    const changed = withRows(work, RESEARCH_AIMS, "questions", (rows) => [
      ...rows,
      ...more.map((id) => ({ id })),
    ])

    expect(audit(changed, "QA-01")).toMatchObject({
      brokenCount: 0,
      openPoints: `No later work names: ${more.join(", ")}.`,
      openPointIds: more,
    })
  })

  it("are a Primary approach about another option than the winner", () => {
    const primary = tableOf(
      work.records[REQS_AND_CONSTRAINTS],
      "approaches"
    ).find(({ selected }) => selected === "Primary")!

    const other = tableOf(work.records[TECH_REGISTRY], "alternatives").find(
      ({ id }) => id !== primary.option
    )!

    const id = textOf(primary, "id")

    const at = (option: string) =>
      audit(
        withCells(work, REQS_AND_CONSTRAINTS, "approaches", id, { option }),
        "QA-02"
      )

    expect(at(textOf(other, "id"))).toMatchObject({
      openPoints: `Not the winner of P4: ${id}.`,
      openPointIds: [id],
    })
    // A gone one is a broken link alone, and one that names none says nothing.
    expect(at("ALT-90").openPoints).toBe(NONE)
    expect(at("").openPoints).toBe(NONE)
  })

  it("are a gap routed to P6 that no hypothesis names", () => {
    const changed = withRows(work, SUBSYSTEMS_AND_TRL, "gaps", (rows) => [
      ...rows,
      { id: "GAP-F81", status: "Routed to P6" },
      { id: "GAP-F82", status: "Closed" },
    ])

    expect(audit(changed, "QA-03").openPoints).toBe(
      "No hypothesis names: GAP-F81."
    )
    expect(audit(changed, "QA-04").openPoints).toBe(
      "No rig criterion names: GAP-F04."
    )
  })

  it("are a refuted hypothesis that a criterion builds on", () => {
    expect(audit(closedWork("Refuted"), "QA-04")).toMatchObject({
      brokenCount: 0,
      openPoints:
        "No rig criterion names: GAP-F04. Refuted: EXP-01, named by DEM-02.",
      openPointIds: ["GAP-F04", "EXP-01"],
    })
  })
})

describe("the result of an audit and its messages", () => {
  const at = (cells: JsonObject, approvedWork: Approved = work) => ({
    result: audit(approvedWork, "QA-04", answers("QA-04", cells)).result,
    errors: researchParityProblems(answers("QA-04", cells), { approvedWork }),
  })

  const twoPoints = withRows(work, SUBSYSTEMS_AND_TRL, "gaps", (rows) => [
    ...rows,
    { id: "GAP-F03X", status: "Routed to P7" },
  ])

  it("fails on a broken link, whatever the team says", () => {
    const broken = without(work, DOE_PLAN, "hypotheses", "EXP-01")

    for (const check of [PASS, PENDING, FAIL, ""]) {
      expect(
        at({ check, explanation: "GAP-F04 is right." }, broken).result
      ).toBe(FAIL)
    }

    expect(
      at({ check: PASS, explanation: "GAP-F04 is right." }, broken).errors
    ).toEqual([
      { field: "audits", row: 3, column: "check", message: REPAIR_LINK_FIRST },
    ])
  })

  it("is what the team says once each open point is named", () => {
    expect(at({ check: FAIL, explanation: "We ask P7." })).toEqual({
      result: FAIL,
      errors: [],
    })
    expect(at({ check: FAIL })).toEqual({
      result: FAIL,
      errors: [
        {
          field: "audits",
          row: 3,
          column: "explanation",
          message: SAY_WHAT_MUST_BE_DONE,
        },
      ],
    })
    expect(at({ check: PENDING })).toEqual({ result: PENDING, errors: [] })
    expect(at({ check: "" })).toEqual({ result: PENDING, errors: [] })
    expect(at({ check: PASS, explanation: "GAP-F04 is later." })).toEqual({
      result: PASS,
      errors: [],
    })
    expect(
      at({ check: PASS, explanation: "Only GAP-F04." }, twoPoints)
    ).toMatchObject({
      result: PENDING,
      errors: [
        {
          column: "explanation",
          message: "Say something about each open point by its ID: GAP-F03X.",
        },
      ],
    })
    expect(
      at({ check: PASS, explanation: "GAP-F04 and GAP-F03X." }, twoPoints)
        .result
    ).toBe(PASS)
    // Nothing to explain.
    expect(audit(work, "QA-01", answers("QA-01", { check: PASS })).result).toBe(
      PASS
    )
  })

  it("takes an ID only as a whole word: RQ-10 is not RQ-1", () => {
    const changed = withRows(work, RESEARCH_AIMS, "questions", (rows) => [
      ...rows,
      { id: "RQ-1" },
    ])

    const said = (explanation: string) =>
      audit(changed, "QA-01", answers("QA-01", { check: PASS, explanation }))
        .result

    expect(said("RQ-10 is for later.")).toBe(PENDING)
    expect(said("RQ-1 is for later.")).toBe(PASS)
  })
})

describe("the checks and totals", () => {
  const run = (values: JsonObject, approvedWork?: Approved) =>
    researchParityChecks.map(({ run: check }) =>
      check({
        records: { [RESEARCH_PARITY]: values },
        limits: startingLimits,
        approvedWork,
      })
    )

  it.each([
    [[], "7 of 7", "5 of 5", "0"],
    [["04G"], "6 of 6", "4 of 4", "1"],
    [["04F", "04G"], "5 of 5", "3 of 3", "2"],
  ] as const)("pass with %j skipped", (skipped, phases, audits, count) => {
    const approvedWork = skipping(work, skipped)
    const values = passingResearchAnswers(approvedWork)

    expect(run(values, approvedWork)).toEqual([
      { found: phases },
      { found: audits },
    ])
    expect(researchParityProblems(values, { approvedWork })).toEqual([])
    expect(researchParityValues(values, { approvedWork })).toMatchObject({
      phasesVerified: phases,
      phasesSkipped: count,
      auditsPassed: audits,
      brokenLinksCount: "0",
      parity: RESEARCH_AGREES,
    })
  })

  it("name the phase and the audit that hold them up", () => {
    const open = withPhase(work, "04E", { state: "open" })

    const values = {
      audits: tableOf(passingResearchAnswers(work), "audits").map((row) =>
        row.id === "QA-04" ? { ...row, check: PENDING } : row
      ),
    }

    expect(run(values, open)).toEqual([
      { found: "6 of 7", problem: "Not verified: P5." },
      { found: "4 of 5", problem: "Not passed: QA-04." },
    ])
    expect(
      researchParityValues(passingResearchAnswers(work), { approvedWork: open })
        .parity
    ).toBe(PARITY_NOT_VERIFIED)
  })

  it("fail for a phase that was skipped without a reason", () => {
    const approvedWork = skipping(work, ["04G"], { ...DISPROVED, why: "" })

    expect(run(passingResearchAnswers(approvedWork), approvedWork)[0]).toEqual({
      found: "6 of 6",
      problem: "Not verified: P7.",
    })
  })

  it("fail while no approved work can be read", () => {
    const values = {
      audits: AUDITS.map(({ row }) => ({ ...row, check: PASS })),
    }

    for (const nothing of [undefined, { phases: [], records: {} }]) {
      const [phases, audits] = run(values, nothing)

      expect(phases).toMatchObject({ found: "0 of 7" })
      expect(phases!.problem).toBeDefined()
      expect(audits).toMatchObject({ found: "0 of 5" })
      expect(audits!.problem).toBeDefined()
      expect(
        researchParityValues(values, { approvedWork: nothing }).parity
      ).toBe(PARITY_NOT_VERIFIED)
    }
  })
})

describe("what marks P8 when it changes", () => {
  it("is every field these functions read, but the hidden copies", () => {
    const read = new Set<string>()

    const records = Object.fromEntries(
      Object.entries(work.records).map(([toolId, payload = {}]) => {
        const watched: JsonObject = {}

        for (const [key, value] of Object.entries(payload)) {
          Object.defineProperty(watched, key, {
            enumerable: true,
            get: () => {
              read.add(`${toolId} ${key}`)

              return value
            },
          })
        }

        return [toolId, watched]
      })
    )

    researchParityValues({}, { approvedWork: { ...work, records } })

    expect(
      // What a screen holds of the instruments follows from P2.3.
      [...read].filter((each) => !each.endsWith(" register")).toSorted()
    ).toEqual(
      researchParityUses.map(({ tool, field }) => `${tool} ${field}`).toSorted()
    )
    expect(
      [...new Set(researchParityUses.map(({ tool }) => tool))].toSorted()
    ).toEqual(researchParityApprovedScreens.toSorted())
  })
})
