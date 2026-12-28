import type { JsonObject } from "@imhogen/engine/db/schema"
import { withGivenIds } from "@imhogen/engine/records/kept-ids"
import { describe, expect, it } from "vitest"

import { withFollowedRows } from "@/lib/followed-rows"
import {
  tableOf,
  type ApprovedPhaseWork,
  type GateWork,
  type LastPhaseApproved,
} from "@/lib/gate"
import {
  EXPLAIN_SPEC,
  REPAIR_LINK_FIRST,
  SAY_WHAT_MUST_BE_DONE,
  auditResultOf,
  auditRowsOf,
  deliverablesOf,
  mentionsId,
  parityChecks,
  parityProblems,
  parityUses,
  parityValues,
  phaseStatusOf,
  specificationRowsOf,
  specificationStateOf,
} from "@/lib/parity-index"
import { startingLimits, type LimitsNow } from "@/lib/project-limits"
import {
  BELIEVE_AND_PUGH,
  BUILD_SAFETY,
  CAD_CLASH_DFMA,
  CONCEPT_SYNTHESIS,
  CONSTR_REQS,
  DEFINITIVE_SPEC,
  FEA_RESULTS,
  FUNCTION_STRUCTURE,
  MASTER_BOM,
  MASTER_SPEC,
  MATH_GROUPS,
  MESH_PARITY,
  MORPH_MATRIX,
  ORGANS,
  PARITY_INDEX,
  PRELIM_LAYOUT,
  PROTO_KIT,
  TEST_VS_SPEC,
  VV_CHARTER,
} from "@/lib/tool-id"
import { typedProblems } from "@/lib/typed-problems"
import { sampleChoiceSettled } from "@/samples/concept-choice"
import { sampleMasterBomSaved } from "@/samples/parts"
import {
  prototypeSaved,
  sampleBuildSafetyPassed,
  sampleProtoKitPassed,
  sampleTestedSpec,
  sampleTests,
  sampleTestsOfSheet,
} from "@/samples/prototype"
import { mensahBonsu, secondPhase } from "@/scripts/db/seed-data"
import { sampleConstrReqs, sampleMathGroups } from "@/scripts/db/seed-layout"
import {
  sampleCadDfmaSettled,
  sampleDefinitiveSpecSettled,
  samplePrelimLayout,
} from "@/scripts/db/seed-layout-rest"
import { sampleMeshParity } from "@/scripts/db/seed-mesh-parity"
import { sampleCharter, sampleResults } from "@/scripts/db/seed-simulation"
import { MEETS } from "@/workbooks/02B/concept-lists"
import { CLOSED } from "@/workbooks/02D/lists"
import { parityIndex } from "@/workbooks/02G/parity-index"
import {
  BEING_CHANGED,
  CHANGE_TO_CHECK,
  EXPLAINED,
  FAIL,
  NONE,
  NOT_MET,
  PARITY_NOT_VERIFIED,
  PARITY_VERIFIED,
  PASS,
  PENDING,
  SHOWN,
  TO_EXPLAIN,
  VERIFIED,
  VERIFIED_THESIS_ONLY,
} from "@/workbooks/02G/parity-tables"
import { NOT_RUN } from "@/lib/failed-tests"

const baseLimits: LimitsNow = {
  ...startingLimits,
  budget_cap: 4200,
  max_dry_mass: 65,
  prototype_budget_cap: 4500,
}

const savedOf = (toolId: string, values: JsonObject) =>
  withGivenIds(toolId, undefined, values)

const conceptsRecords = secondPhase(mensahBonsu, sampleChoiceSettled)

const sampleOf = (toolId: string): JsonObject =>
  savedOf(
    toolId,
    conceptsRecords.find((record) => record.toolId === toolId)!.values
  )

// Complete approved records for P1 to P6 with all checks passing.
function fullApprovedWork({
  limits02B = baseLimits,
  limits02C = baseLimits,
  records: overrides = {},
  phases: phaseOverrides = {},
}: {
  limits02B?: LimitsNow
  limits02C?: LimitsNow
  records?: Record<string, JsonObject | undefined>
  phases?: Partial<
    Record<ApprovedPhaseWork["workbook"], Partial<ApprovedPhaseWork>>
  >
} = {}): LastPhaseApproved {
  const mathSaved = savedOf(MATH_GROUPS, sampleMathGroups)

  const feaSaved = savedOf(FEA_RESULTS, sampleResults)

  const hotspotsClosed = {
    ...feaSaved,
    hotspots: tableOf(feaSaved, "hotspots").map((row) => ({
      ...row,
      status: CLOSED,
    })),
  }

  const testsSaved = prototypeSaved({
    ...sampleTests(),
    specifications: sampleTestedSpec.specifications!,
  })

  const records = {
    [MASTER_SPEC]: sampleTestedSpec,
    [FUNCTION_STRUCTURE]: sampleOf(FUNCTION_STRUCTURE),
    [MORPH_MATRIX]: sampleOf(MORPH_MATRIX),
    [CONCEPT_SYNTHESIS]: sampleOf(CONCEPT_SYNTHESIS),
    [BELIEVE_AND_PUGH]: savedOf(BELIEVE_AND_PUGH, sampleChoiceSettled),
    [ORGANS]: sampleOf(ORGANS),
    [CONSTR_REQS]: savedOf(CONSTR_REQS, sampleConstrReqs),
    [MATH_GROUPS]: mathSaved,
    [PRELIM_LAYOUT]: savedOf(PRELIM_LAYOUT, samplePrelimLayout),
    [DEFINITIVE_SPEC]: savedOf(DEFINITIVE_SPEC, sampleDefinitiveSpecSettled),
    [CAD_CLASH_DFMA]: savedOf(CAD_CLASH_DFMA, sampleCadDfmaSettled),
    [VV_CHARTER]: savedOf(VV_CHARTER, sampleCharter),
    [MESH_PARITY]: {
      ...savedOf(MESH_PARITY, sampleMeshParity),
      calculations: mathSaved.calculations!,
    },
    [FEA_RESULTS]: hotspotsClosed,
    [MASTER_BOM]: {
      ...sampleMasterBomSaved,
      hotspots: hotspotsClosed.hotspots,
    },
    [PROTO_KIT]: prototypeSaved(sampleProtoKitPassed),
    [BUILD_SAFETY]: prototypeSaved(sampleBuildSafetyPassed),
    [TEST_VS_SPEC]: testsSaved,
    ...overrides,
  } satisfies GateWork["records"]

  const basePhases: ApprovedPhaseWork[] = (
    [
      ["02A", "Brief and specifications", "AG-1", baseLimits],
      ["02B", "Concepts", "AG-2", limits02B],
      ["02C", "Layout and calculations", "AG-3", limits02C],
      ["02D", "Simulation", "AG-4", baseLimits],
      ["02E", "Parts list and drawings", "AG-5", baseLimits],
      ["02F", "Prototype and tests", "AG-6", baseLimits],
    ] as const
  ).map(([workbook, name, gate, limits]) => ({
    workbook,
    name,
    gate,
    version: 1,
    state: "approved",
    isThesisOnly: false,
    hasOpenMark: false,
    limits,
    ...phaseOverrides[workbook],
  }))

  return { phases: basePhases, records }
}

describe("1. phaseStatusOf and deliverablesOf", () => {
  it.each([
    ["missing phase", undefined, BEING_CHANGED, false],
    [
      "open",
      { state: "open" as const, isThesisOnly: false, hasOpenMark: false },
      BEING_CHANGED,
      false,
    ],
    [
      "open_for_change",
      {
        state: "open_for_change" as const,
        isThesisOnly: false,
        hasOpenMark: false,
      },
      BEING_CHANGED,
      false,
    ],
    [
      "in_review",
      { state: "in_review" as const, isThesisOnly: false, hasOpenMark: false },
      BEING_CHANGED,
      false,
    ],
    [
      "sent_back",
      { state: "sent_back" as const, isThesisOnly: false, hasOpenMark: false },
      BEING_CHANGED,
      false,
    ],
    [
      "approved with open mark",
      { state: "approved" as const, isThesisOnly: false, hasOpenMark: true },
      CHANGE_TO_CHECK,
      false,
    ],
    [
      "thesis-only approved with open mark (mark wins)",
      {
        state: "approved_thesis_only" as const,
        isThesisOnly: true,
        hasOpenMark: true,
      },
      CHANGE_TO_CHECK,
      false,
    ],
    [
      "approved with thesis-only pass",
      {
        state: "approved_thesis_only" as const,
        isThesisOnly: true,
        hasOpenMark: false,
      },
      VERIFIED_THESIS_ONLY,
      true,
    ],
    [
      "approved",
      { state: "approved" as const, isThesisOnly: false, hasOpenMark: false },
      VERIFIED,
      true,
    ],
  ])("handles %s", (_, phase, status, isVerified) => {
    expect(phaseStatusOf(phase)).toEqual({ status, isVerified })
  })

  it("reads version in force or '-' when unapproved", () => {
    const work = fullApprovedWork({
      phases: {
        "02B": { state: "open_for_change", version: 1 },
        "02E": { hasOpenMark: true, version: 2 },
        "02F": { state: "approved_thesis_only", isThesisOnly: true },
      },
    })

    expect(
      deliverablesOf(work).map(
        ({ shortPhase, version, status, isVerified }) => [
          shortPhase,
          version,
          status,
          isVerified,
        ]
      )
    ).toEqual([
      ["P1", "1", VERIFIED, true],
      ["P2", "1", BEING_CHANGED, false],
      ["P3", "1", VERIFIED, true],
      ["P4", "1", VERIFIED, true],
      ["P5", "2", CHANGE_TO_CHECK, false],
      ["P6", "1", VERIFIED_THESIS_ONLY, true],
    ])

    expect(deliverablesOf(undefined)[0]).toMatchObject({
      version: "-",
      status: BEING_CHANGED,
      isVerified: false,
    })
  })
})

describe("2. specificationStateOf and specificationRowsOf", () => {
  it.each([
    [
      "one test Fail overrides passing tests, checks and text",
      [{ result: PASS }, { result: FAIL }],
      [{ result: PASS }],
      "Some text",
      NOT_MET,
    ],
    [
      "one test Not run -> Not met",
      [{ result: NOT_RUN }],
      [{ result: PASS }],
      "Some text",
      NOT_MET,
    ],
    [
      "all tests Pass -> Shown (even if DFMA is Not met)",
      [{ result: PASS }],
      [{ result: NOT_MET }],
      "",
      SHOWN,
    ],
    [
      "no tests, at least one check all Pass -> Shown",
      [],
      [{ result: PASS }, { result: PASS }],
      "",
      SHOWN,
    ],
    [
      "no tests, one check Not met -> Not met",
      [],
      [{ result: PASS }, { result: NOT_MET }],
      "Some text",
      NOT_MET,
    ],
    [
      "no tests, no checks, written text -> Explained",
      [],
      [],
      "Read from motor datasheet, page 2",
      EXPLAINED,
    ],
    [
      "no tests, no checks, empty text -> To explain",
      [],
      [],
      "   ",
      TO_EXPLAIN,
    ],
  ])("%s", (_, tests, checks, otherwise, expected) => {
    expect(specificationStateOf(tests, checks, otherwise)).toBe(expected)
  })

  it("formats Shown by with tests and DFMA checks and uses 02C's limits", () => {
    const work = fullApprovedWork()
    const rows = specificationRowsOf(undefined, work)

    expect(rows).toHaveLength(23)
    expect(rows.find(({ id }) => id === "DS-001")).toMatchObject({
      shownBy: "TST-02 Pass",
      state: SHOWN,
      target: "At least 150 kg/hr",
    })
    expect(rows.find(({ id }) => id === "DS-008")).toMatchObject({
      shownBy: "DFM-03 Pass",
      state: SHOWN,
    })
    expect(rows.find(({ id }) => id === "DS-015")).toMatchObject({
      shownBy: "DFM-04 Pass",
      state: SHOWN,
    })
    expect(rows.find(({ id }) => id === "DS-021")).toMatchObject({
      shownBy: "-",
      state: TO_EXPLAIN,
    })

    // A specification named by both a test and a design check joins them with "; ".
    const cadSaved = savedOf(CAD_CLASH_DFMA, sampleCadDfmaSettled)

    const withBoth = fullApprovedWork({
      records: {
        [CAD_CLASH_DFMA]: {
          ...cadSaved,
          dfma: tableOf(cadSaved, "dfma").map((row) =>
            row.id === "DFM-03" ? { ...row, spec: "DS-008, DS-001" } : row
          ),
        },
      },
    })

    expect(
      specificationRowsOf(undefined, withBoth).find(({ id }) => id === "DS-001")
        ?.shownBy
    ).toBe("TST-02 Pass; DFM-03 Pass")

    // Lowering the current project limits does not affect DFM-04 when 02C's kept limits stay 65 kg.
    const loweredLive = parityValues(
      {},
      { approvedWork: fullApprovedWork({ limits02C: baseLimits }) }
    )

    expect(
      tableOf(loweredLive, "specifications").find(({ id }) => id === "DS-015")
    ).toMatchObject({ shownBy: "DFM-04 Pass", state: SHOWN })
  })
})

describe("3. Cross-phase audit: every broken link and open point", () => {
  it("gives no broken links and no open points when screens have no answers", () => {
    const audits = auditRowsOf(undefined, { phases: [], records: {} })

    for (const audit of audits) {
      expect(audit.brokenCount).toBe(0)
      expect(audit.brokenLinks).toBe(NONE)
      expect(audit.openPointIds).toEqual([])
      expect(audit.openPoints).toBe(NONE)
    }
  })

  it("QA-01: detects missing winner, gone Fixed Specs Not Met, and unpassed not-met specs", () => {
    // 1. No winning concept when 02B's budget cap is too low for every concept.
    const noWinnerWork = fullApprovedWork({
      limits02B: { ...baseLimits, budget_cap: 100 },
    })

    expect(auditRowsOf(undefined, noWinnerWork)[0]).toMatchObject({
      id: "QA-01",
      brokenCount: 1,
      brokenLinks: "No winning concept.",
      result: FAIL,
    })

    // 2. Winner's Fixed Specs Not Met names one gone spec (DS-099), one spec with no
    // passing test (DS-003), and one spec with a passing test (DS-001, so not open).
    const concepts = sampleOf(CONCEPT_SYNTHESIS)

    const edited = {
      ...concepts,
      concepts: tableOf(concepts, "concepts").map((row) =>
        row.id === "C1"
          ? {
              ...row,
              meetsFixed: MEETS.partial,
              notMet: "DS-099, DS-003, DS-001",
            }
          : row
      ),
    }

    const work = fullApprovedWork({
      records: { [CONCEPT_SYNTHESIS]: edited },
    })

    expect(auditRowsOf(undefined, work)[0]).toMatchObject({
      brokenCount: 1,
      brokenLinks: "Gone: DS-099, named by C1.",
      openPointIds: ["DS-003"],
      openPoints: "No test passes: DS-003.",
      result: FAIL,
    })
  })

  it("QA-02: detects gone function/organ links, unlinked organs and ungrouped calculations", () => {
    // In the full sample, ORG-08 and MM-4 are open points and there are no broken links.
    const baseline = auditRowsOf(undefined, fullApprovedWork())[1]!

    expect(baseline.brokenCount).toBe(0)
    expect(baseline.brokenLinks).toBe(NONE)
    expect(baseline.openPointIds).toEqual(["ORG-08", "MM-4"])
    expect(baseline.openPoints).toBe(
      "No requirement names: ORG-08. In no group: MM-4."
    )

    // Remove ORG-01 from 02B-P4.4-4.5 so requirements naming ORG-01 break.
    const organs = sampleOf(ORGANS)

    const withoutOrg01 = {
      ...organs,
      organs: tableOf(organs, "organs").filter((row) => row.id !== "ORG-01"),
    }

    const broken = auditRowsOf(
      undefined,
      fullApprovedWork({ records: { [ORGANS]: withoutOrg01 } })
    )[1]!

    expect(broken.brokenCount).toBeGreaterThan(0)
    expect(broken.brokenLinks).toContain("Gone: ORG-01, named by RQN-")
    expect(broken.result).toBe(FAIL)
  })

  it("QA-03: detects gone/changed calculation (with rounded), gone load, gone material part, and uncovered load", () => {
    const baseline = auditRowsOf(undefined, fullApprovedWork())[2]!

    expect(baseline.brokenCount).toBe(0)
    expect(baseline.openPointIds).toEqual([])

    // Change MM-3 result in 02C (without updating 02D's hidden copy), remove LD-01,
    // remove PRT-01, and add an uncovered load LD-99.
    const math = savedOf(MATH_GROUPS, sampleMathGroups)

    const changedMath = {
      ...math,
      calculations: tableOf(math, "calculations").map((row) =>
        row.id === "MM-3" ? { ...row, torque: 999 } : row
      ),
    }

    const reqs = savedOf(CONSTR_REQS, sampleConstrReqs)

    const editedReqs = {
      ...reqs,
      loads: [
        ...tableOf(reqs, "loads").filter((row) => row.id !== "LD-01"),
        { id: "LD-99", loadCase: "Extra shock" },
      ],
    }

    const defSpec = savedOf(DEFINITIVE_SPEC, sampleDefinitiveSpecSettled)

    const editedParts = {
      ...defSpec,
      parts: tableOf(defSpec, "parts").filter((row) => row.id !== "PRT-01"),
    }

    const broken = auditRowsOf(
      undefined,
      fullApprovedWork({
        records: {
          [MATH_GROUPS]: changedMath,
          [CONSTR_REQS]: editedReqs,
          [DEFINITIVE_SPEC]: editedParts,
        },
      })
    )[2]!

    expect(broken.brokenLinks).toContain("Gone:")
    expect(broken.brokenLinks).toContain("LD-01, named by SIM-")
    expect(broken.brokenLinks).toContain("PRT-01, named by VVM-")
    expect(broken.brokenLinks).toContain("Changed since: MM-3.")
    expect(broken.openPointIds).toEqual(["LD-99"])
    expect(broken.openPoints).toBe("No load case covers: LD-99.")
    expect(broken.result).toBe(FAIL)

    // Rounding tolerance: tiny floating-point difference that matches after `rounded` is NOT broken.
    const parityCopy = {
      ...savedOf(MESH_PARITY, sampleMeshParity),
      calculations: tableOf(math, "calculations").map((row) => ({ ...row })),
    }

    expect(
      auditRowsOf(
        undefined,
        fullApprovedWork({ records: { [MESH_PARITY]: parityCopy } })
      )[2]!.brokenCount
    ).toBe(0)

    // Gone calculation named by PAR-01.
    const withoutMm = {
      ...math,
      calculations: tableOf(math, "calculations").filter(
        (row) => row.id !== "MM-3"
      ),
    }

    const goneCalc = auditRowsOf(
      undefined,
      fullApprovedWork({ records: { [MATH_GROUPS]: withoutMm } })
    )[2]!

    expect(goneCalc.brokenLinks).toContain("Gone: MM-3, named by PAR-")
  })

  it("QA-04: detects gone hotspot in 02E, missing hotspot row, and unsynced hotspot", () => {
    const baseline = auditRowsOf(undefined, fullApprovedWork())[3]!

    expect(baseline.brokenCount).toBe(0)
    expect(baseline.openPointIds).toEqual([])
    expect(baseline.openPoints).toBe(NONE)

    // Add OPT-04 in 02D (no row in 02E), set OPT-01 to No in 02E, and add a row naming gone OPT-09.
    const fea = savedOf(FEA_RESULTS, sampleResults)

    const withExtraHotspot = {
      ...fea,
      hotspots: [
        ...tableOf(fea, "hotspots").map((row) => ({
          ...row,
          status: CLOSED,
        })),
        { id: "OPT-04", hotspot: "Frame weld", change: "Add gusset" },
      ],
    }

    const editedBom = {
      ...sampleMasterBomSaved,
      changes: [
        ...tableOf(sampleMasterBomSaved, "changes").map((row) =>
          row.hotspot === "OPT-01" ? { ...row, inPartsList: "No" } : row
        ),
        { hotspot: "OPT-09", partsChanged: "BOM-01", inPartsList: "Yes" },
      ],
    }

    const broken = auditRowsOf(
      undefined,
      fullApprovedWork({
        records: { [FEA_RESULTS]: withExtraHotspot, [MASTER_BOM]: editedBom },
      })
    )[3]!

    expect(broken.brokenLinks).toBe(
      "Gone: OPT-09. No change recorded for: OPT-04. Change not in the parts list: OPT-01."
    )
    expect(broken.openPointIds).toEqual([])
    expect(broken.result).toBe(FAIL)
  })

  it("QA-05: detects gone kit/deviation part, gone/changed spec on test, unkitted BOM part and open change order", () => {
    const baseline = auditRowsOf(undefined, fullApprovedWork())[4]!

    expect(baseline.brokenCount).toBe(0)
    expect(baseline.openPointIds).toEqual([])

    // Thesis-only sheet tests have open change order ECO-P6-01.
    const thesisOnly = auditRowsOf(
      undefined,
      fullApprovedWork({
        records: {
          [TEST_VS_SPEC]: prototypeSaved({
            ...sampleTestsOfSheet,
            specifications: sampleTestedSpec.specifications!,
          }),
        },
      })
    )[4]!

    expect(thesisOnly.brokenCount).toBe(0)
    expect(thesisOnly.openPointIds).toEqual(["ECO-P6-01"])
    expect(thesisOnly.openPoints).toBe("Still open: ECO-P6-01.")

    // Remove BOM-18 from kits (unkitted), add gone BOM-99 to kit SRC-01 and gone BOM-98 to DEV-01,
    // remove DS-022 from Master Spec, and change DS-001 target from 150 to 180.
    const kits = prototypeSaved(sampleProtoKitPassed)

    const editedKits = {
      ...kits,
      kits: tableOf(kits, "kits").map((row) =>
        row.id === "SRC-01"
          ? { ...row, parts: `${String(row.parts)}, BOM-99` }
          : {
              ...row,
              parts: String(row.parts)
                .split(", ")
                .filter((id) => id !== "BOM-18")
                .join(", "),
            }
      ),
    }

    const safety = prototypeSaved(sampleBuildSafetyPassed)

    const editedSafety = {
      ...safety,
      deviations: tableOf(safety, "deviations").map((row) =>
        row.id === "DEV-01" ? { ...row, part: "BOM-98" } : row
      ),
    }

    const editedSpec = {
      ...sampleTestedSpec,
      specifications: tableOf(sampleTestedSpec, "specifications")
        .filter((row) => row.id !== "DS-022")
        .map((row) => (row.id === "DS-001" ? { ...row, target: 180 } : row)),
    }

    const broken = auditRowsOf(
      undefined,
      fullApprovedWork({
        records: {
          [PROTO_KIT]: editedKits,
          [BUILD_SAFETY]: editedSafety,
          [MASTER_SPEC]: editedSpec,
        },
      })
    )[4]!

    expect(broken.brokenLinks).toContain("BOM-99, named by SRC-01")
    expect(broken.brokenLinks).toContain("BOM-98, named by DEV-01")
    expect(broken.brokenLinks).toContain("DS-022, named by TST-01")
    expect(broken.brokenLinks).toContain("Changed since: DS-001.")
    expect(broken.openPointIds).toEqual(["BOM-18"])
    expect(broken.openPoints).toBe("In no kit: BOM-18.")
    expect(broken.result).toBe(FAIL)

    // Tiny numeric rounding difference on spec target does NOT count as changed.
    const roundedSpec = {
      ...sampleTestedSpec,
      specifications: tableOf(sampleTestedSpec, "specifications").map((row) =>
        row.id === "DS-001" ? { ...row, target: 150.00000001 } : row
      ),
    }

    expect(
      auditRowsOf(
        undefined,
        fullApprovedWork({ records: { [MASTER_SPEC]: roundedSpec } })
      )[4]!.brokenCount
    ).toBe(0)
  })

  it("caps sentences at five items and appends 'and 3 more'", () => {
    const bom = {
      ...sampleMasterBomSaved,
      parts: Array.from({ length: 8 }, (_, index) => ({
        id: `BOM-0${index + 1}`,
        name: `Part ${index + 1}`,
      })),
    }

    const kits = { kits: [{ id: "SRC-01", parts: "" }] }

    const audit = auditRowsOf(
      undefined,
      fullApprovedWork({ records: { [MASTER_BOM]: bom, [PROTO_KIT]: kits } })
    )[4]!

    expect(audit.openPoints).toBe(
      "In no kit: BOM-01, BOM-02, BOM-03, BOM-04, BOM-05 and 3 more."
    )
  })
})

// Notes every key that is read of these answers.
const watched = (
  toolId: string,
  answers: JsonObject,
  read: Set<string>
): JsonObject =>
  Object.defineProperties(
    {},
    Object.fromEntries(
      Object.entries(answers).map(([key, value]) => [
        key,
        {
          enumerable: true,
          get: () => {
            read.add(`${toolId} ${key}`)

            return value
          },
        },
      ])
    )
  )

it("lists every field of an earlier phase it reads, so a change of one marks the last phase", () => {
  const work = fullApprovedWork()
  const read = new Set<string>()

  const records = Object.fromEntries(
    Object.entries(work.records).map(([toolId, answers]) => [
      toolId,
      answers && watched(toolId, answers, read),
    ])
  )

  parityValues({}, { approvedWork: { ...work, records } })

  const listed = new Set([
    `${MASTER_SPEC} specifications`, // named by the definition
    ...parityUses.map(({ tool, field }) => `${tool} ${field}`),
  ])

  expect(read.size).toBeGreaterThan(20)
  expect([...read].filter((each) => !listed.has(each)).toSorted()).toEqual([])
})

describe("4. Whole-word ID matching and QA result table", () => {
  it("matches IDs as whole words only: MM-10 is not MM-1", () => {
    expect(mentionsId("Explained MM-10 thoroughly.", "MM-1")).toBe(false)
    expect(mentionsId("Explained MM-10 thoroughly.", "MM-10")).toBe(true)
    expect(mentionsId("MM-1: explained.", "MM-1")).toBe(true)
    expect(mentionsId("(MM-1) and MM-4", "MM-1")).toBe(true)
    expect(mentionsId("X-MM-1", "MM-1")).toBe(false)
    expect(mentionsId("MM-1-B", "MM-1")).toBe(false)
    expect(mentionsId("ECO-P6-010 closed.", "ECO-P6-01")).toBe(false)
    expect(mentionsId("ECO-P6-01 waits for seal.", "ECO-P6-01")).toBe(true)
  })

  it.each([
    [1, PASS, [], FAIL],
    [1, PENDING, [], FAIL],
    [0, FAIL, [], FAIL],
    [0, PENDING, [], PENDING],
    [0, "", [], PENDING],
    [0, PASS, ["MM-4"], PENDING],
    [0, PASS, [], PASS],
  ])(
    "broken=%i check=%j missing=%j -> %s",
    (brokenCount, check, missingOpenPoints, expected) => {
      expect(auditResultOf({ brokenCount, check, missingOpenPoints })).toBe(
        expected
      )
    }
  )

  it("treats MM-10 in explanation as NOT covering MM-1", () => {
    const math = {
      groups: [],
      calculations: [{ id: "MM-1", purpose: "Test" }],
    }

    const rows = auditRowsOf(
      {
        audits: [
          { id: "QA-01", check: PASS, explanation: "" },
          { id: "QA-02", check: PASS, explanation: "MM-10 is covered." },
        ],
      },
      fullApprovedWork({
        records: { [MATH_GROUPS]: math, [ORGANS]: undefined },
      })
    )

    expect(rows[1]!.missingOpenPoints).toEqual(["MM-1"])
    expect(rows[1]!.result).toBe(PENDING)
  })
})

describe("5. Wrong answers, quiet untouched rows, checks G-7.1..G-7.3 and Parity total", () => {
  it("reports all four wrong-answer messages and keeps Pending quiet", () => {
    const work = fullApprovedWork({
      limits02B: { ...baseLimits, budget_cap: 100 }, // breaks QA-01
    })

    const values: JsonObject = {
      specifications: [], // DS-003..021 are To explain
      audits: [
        { id: "QA-01", check: PASS, explanation: "" }, // Pass while broken
        { id: "QA-02", check: PASS, explanation: "ORG-08 explained." }, // missing MM-4
        { id: "QA-03", check: FAIL, explanation: "" }, // Fail with no text
        { id: "QA-04", check: PENDING, explanation: "" }, // Pending is no wrong answer
        { id: "QA-05", check: PASS, explanation: "" }, // Clean Pass
      ],
    }

    const errors = parityProblems(values, { approvedWork: work })

    expect(errors).toContainEqual({
      field: "specifications",
      row: 2, // DS-003
      column: "otherwise",
      message: EXPLAIN_SPEC,
    })
    expect(errors).toContainEqual({
      field: "audits",
      row: 0,
      column: "check",
      message: REPAIR_LINK_FIRST,
    })
    expect(errors).toContainEqual({
      field: "audits",
      row: 1,
      column: "explanation",
      message: "Say something about each open point by its ID: MM-4.",
    })
    expect(errors).toContainEqual({
      field: "audits",
      row: 2,
      column: "explanation",
      message: SAY_WHAT_MUST_BE_DONE,
    })
    expect(
      errors.some(({ field, row }) => field === "audits" && row === 3)
    ).toBe(false)

    // On the page (`typedProblems`), untouched rows stay quiet (as withFollowedRows
    // populates every specification row with an empty `otherwise` cell).
    const followed = withFollowedRows(
      parityIndex,
      {
        audits: [
          { id: "QA-01", check: PENDING, explanation: "" },
          { id: "QA-02", check: PASS, explanation: "ORG-08 explained." },
        ],
      },
      {},
      work.records
    )

    const liveQuiet = typedProblems(PARITY_INDEX, followed, parityIndex, {
      limits: baseLimits,
      records: {},
      approvedWork: work,
    })

    expect(liveQuiet.some(({ field }) => field === "specifications")).toBe(
      false
    )
    expect(liveQuiet).toContainEqual({
      field: "audits",
      row: 1,
      column: "explanation",
      message: "Say something about each open point by its ID: MM-4.",
    })
  })

  it("runs G-7.1, G-7.2 (including 0 of 0), G-7.3 and Parity total", () => {
    const [g71, g72, g73] = parityChecks

    // Empty specifications -> 0 of 0 and passes!
    expect(
      g72!.run({
        records: {},
        limits: baseLimits,
        approvedWork: { phases: [], records: {} },
      })
    ).toEqual({ found: "0 of 0" })

    // Partial sample: P5 unverified, DS-021 unexplained, QA-05 Pending.
    const work = fullApprovedWork({
      phases: { "02E": { hasOpenMark: true } },
    })

    const specsExplained = tableOf(sampleTestedSpec, "specifications")
      .filter(({ id }) => id !== "DS-021")
      .map(({ id }) => ({ id, otherwise: "Checked." }))

    const partialRecord: JsonObject = {
      specifications: specsExplained,
      audits: [
        { id: "QA-01", check: PASS, explanation: "" },
        { id: "QA-02", check: PASS, explanation: "ORG-08 and MM-4 checked." },
        { id: "QA-03", check: PASS, explanation: "" },
        { id: "QA-04", check: PASS, explanation: "" },
        { id: "QA-05", check: PENDING, explanation: "" },
      ],
    }

    expect(
      g71!.run({
        records: { [PARITY_INDEX]: partialRecord },
        limits: baseLimits,
        approvedWork: work,
      })
    ).toEqual({ found: "5 of 6", problem: "Not verified: P5." })

    expect(
      g72!.run({
        records: { [PARITY_INDEX]: partialRecord },
        limits: baseLimits,
        approvedWork: work,
      })
    ).toEqual({ found: "22 of 23", problem: "To explain: DS-021." })

    expect(
      g73!.run({
        records: { [PARITY_INDEX]: partialRecord },
        limits: baseLimits,
        approvedWork: work,
      })
    ).toEqual({ found: "4 of 5", problem: "Not passed: QA-05." })

    expect(parityValues(partialRecord, { approvedWork: work }).parity).toBe(
      PARITY_NOT_VERIFIED
    )

    // Complete -> all three checks pass and Parity says "100% parity verified".
    const allGoodWork = fullApprovedWork()

    const completeRecord: JsonObject = {
      specifications: [
        ...specsExplained,
        { id: "DS-021", otherwise: "Motor nameplate 230 V." },
      ],
      audits: [
        { id: "QA-01", check: PASS, explanation: "" },
        { id: "QA-02", check: PASS, explanation: "ORG-08 and MM-4 checked." },
        { id: "QA-03", check: PASS, explanation: "" },
        { id: "QA-04", check: PASS, explanation: "" },
        { id: "QA-05", check: PASS, explanation: "" },
      ],
    }

    expect(
      g71!.run({
        records: { [PARITY_INDEX]: completeRecord },
        limits: baseLimits,
        approvedWork: allGoodWork,
      })
    ).toEqual({ found: "6 of 6" })
    expect(
      g72!.run({
        records: { [PARITY_INDEX]: completeRecord },
        limits: baseLimits,
        approvedWork: allGoodWork,
      })
    ).toEqual({ found: "23 of 23" })
    expect(
      g73!.run({
        records: { [PARITY_INDEX]: completeRecord },
        limits: baseLimits,
        approvedWork: allGoodWork,
      })
    ).toEqual({ found: "5 of 5" })
    expect(
      parityValues(completeRecord, { approvedWork: allGoodWork })
    ).toMatchObject({
      specsSettled: "23 of 23",
      specsNotMet: "0",
      phasesVerified: "6 of 6",
      auditsPassed: "5 of 5",
      brokenLinksCount: "0",
      parity: PARITY_VERIFIED,
    })
  })
})
