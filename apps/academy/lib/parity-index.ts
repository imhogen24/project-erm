import type { JsonObject } from "@imhogen/engine/db/schema"
import { picksOf } from "@imhogen/engine/fields/multi-pick"
import type { FieldError } from "@imhogen/engine/records/validate"

import type { Workbook } from "@/db/workbook-list"
import { dfmaResultsOf } from "@/lib/cad-dfma"
import { calculationsOf } from "@/lib/calculations"
import { changeOrdersOf } from "@/lib/change-orders"
import { judge, NOTHING } from "@/lib/concept-choice"
import { NOT_RUN } from "@/lib/failed-tests"
import {
  tableOf,
  type ApprovedPhaseWork,
  type GateCheck,
  type GateUse,
  type GateWork,
  type LastPhaseApproved,
} from "@/lib/gate"
import { namedProblem } from "@/lib/named-problem"
import { simulationChangesOf } from "@/lib/parts-list"
import { rounded, startingLimits, type LimitsNow } from "@/lib/project-limits"
import { textIn } from "@/lib/proto-kit"
import { prototypeTestsOf } from "@/lib/prototype-tests"
import { targetIn, targetText } from "@/lib/spec-targets"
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
import { PASS as DFMA_PASS } from "@/workbooks/02C/lists"
import { FAIL as TEST_FAIL, PASS as TEST_PASS } from "@/workbooks/02F/lists"
import { testsTable } from "@/workbooks/02F/test-table"
import {
  AUDIT_ROWS,
  BEING_CHANGED,
  CHANGE_TO_CHECK,
  DELIVERABLE_PHASES,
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
  auditsTable,
  deliverablesTable,
  specificationsTable,
  type AuditId,
} from "@/workbooks/02G/parity-tables"

// Pure functions for 02G-P7.1 Parity & TDP Index: the deliverables index, the
// specification traceability rows, the five cross-phase parity audits, the wrong-answer
// rules, and the three gate checks (G-7.1, G-7.2, G-7.3). The page, the checks,
// submission, PDF and export all call these with the approved work in force.

export const EXPLAIN_SPEC = "Say how this specification is shown to be met."

export const REPAIR_LINK_FIRST =
  "A link is broken. Change the phase that holds it first."

export const SAY_WHAT_MUST_BE_DONE = "Say what must be done."

// Every earlier screen that 02G-P7.1 reads from its approved version in force.
export const parityApprovedScreens: readonly string[] = [
  MASTER_SPEC,
  FUNCTION_STRUCTURE,
  MORPH_MATRIX,
  CONCEPT_SYNTHESIS,
  BELIEVE_AND_PUGH,
  ORGANS,
  CONSTR_REQS,
  MATH_GROUPS,
  PRELIM_LAYOUT,
  DEFINITIVE_SPEC,
  CAD_CLASH_DFMA,
  VV_CHARTER,
  MESH_PARITY,
  FEA_RESULTS,
  MASTER_BOM,
  PROTO_KIT,
  BUILD_SAFETY,
  TEST_VS_SPEC,
]

// Every field of an earlier phase read by these functions that the definition of
// 02G-P7.1 does not name itself (02A-P1.6 specifications is named by rowsFrom).
export const parityUses: readonly GateUse[] = (
  [
    [FUNCTION_STRUCTURE, "functions"],
    [FUNCTION_STRUCTURE, "evokedFunctions"],
    [MORPH_MATRIX, "matrix"],
    [CONCEPT_SYNTHESIS, "concepts"],
    [CONCEPT_SYNTHESIS, "path"],
    [BELIEVE_AND_PUGH, "believe"],
    [BELIEVE_AND_PUGH, "pugh"],
    [ORGANS, "organs"],
    [CONSTR_REQS, "requirements"],
    [CONSTR_REQS, "loads"],
    [MATH_GROUPS, "groups"],
    [MATH_GROUPS, "calculations"],
    [PRELIM_LAYOUT, "zones"],
    [DEFINITIVE_SPEC, "parts"],
    [CAD_CLASH_DFMA, "cad"],
    [CAD_CLASH_DFMA, "dfma"],
    [VV_CHARTER, "materials"],
    [VV_CHARTER, "cases"],
    [MESH_PARITY, "calculations"],
    [MESH_PARITY, "parity"],
    [FEA_RESULTS, "hotspots"],
    [MASTER_BOM, "parts"],
    [MASTER_BOM, "changes"],
    [PROTO_KIT, "kits"],
    [BUILD_SAFETY, "deviations"],
    [BUILD_SAFETY, "checks"],
    [TEST_VS_SPEC, "specifications"],
    [TEST_VS_SPEC, "tests"],
    [TEST_VS_SPEC, "changeOrders"],
  ] as const
).map(([tool, field]) => ({ screen: PARITY_INDEX, tool, field }))

const hasAnswers = (payload: JsonObject | undefined): payload is JsonObject =>
  payload !== undefined && Object.keys(payload).length > 0

const limitsOf = (
  approvedWork: LastPhaseApproved | undefined,
  workbook: Workbook
): LimitsNow =>
  approvedWork?.phases.find((phase) => phase.workbook === workbook)?.limits ??
  startingLimits

const sameNumber = (a: number | undefined, b: number | undefined) =>
  a === b || (a !== undefined && b !== undefined && rounded(a) === rounded(b))

// An ID counts in an explanation only as a whole word: MM-10 is not MM-1.
export function mentionsId(text: string, id: string): boolean {
  if (id === "" || text === "") {
    return false
  }

  const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

  return new RegExp(`(?<![A-Za-z0-9_-])${escaped}(?![A-Za-z0-9_-])`).test(text)
}

// ---- 1. Deliverables index ----

export type PhaseStatus =
  | typeof VERIFIED
  | typeof VERIFIED_THESIS_ONLY
  | typeof CHANGE_TO_CHECK
  | typeof BEING_CHANGED

export type DeliverableRow = {
  workbook: Workbook
  shortPhase: string
  version: string
  status: PhaseStatus
  isVerified: boolean
}

export type PhaseStanding = { status: PhaseStatus; isVerified: boolean }

export function phaseStatusOf(
  phase:
    | Pick<ApprovedPhaseWork, "state" | "isThesisOnly" | "hasOpenMark">
    | undefined
): PhaseStanding {
  if (
    !phase ||
    (phase.state !== "approved" && phase.state !== "approved_thesis_only")
  ) {
    return { status: BEING_CHANGED, isVerified: false }
  }

  if (phase.hasOpenMark) {
    return { status: CHANGE_TO_CHECK, isVerified: false }
  }

  if (phase.isThesisOnly || phase.state === "approved_thesis_only") {
    return { status: VERIFIED_THESIS_ONLY, isVerified: true }
  }

  return { status: VERIFIED, isVerified: true }
}

export function deliverablesOf(
  approvedWork: LastPhaseApproved | undefined
): DeliverableRow[] {
  return DELIVERABLE_PHASES.map(({ workbook, shortPhase }) => {
    const found = approvedWork?.phases.find(
      (phase) => phase.workbook === workbook
    )

    return {
      workbook,
      shortPhase,
      version: found?.version !== undefined ? String(found.version) : NOTHING,
      ...phaseStatusOf(found),
    }
  })
}

// G-7.1, which the closing checklist of P7.3 says too.
export const areAllPhasesVerified = (
  approvedWork: LastPhaseApproved | undefined
) => deliverablesOf(approvedWork).every(({ isVerified }) => isVerified)

// ---- 2. Specifications and how each is shown to be met ----

export type SpecState =
  typeof SHOWN | typeof EXPLAINED | typeof NOT_MET | typeof TO_EXPLAIN

export type SpecificationTraceRow = {
  id: string
  parameter: string
  target: string
  shownBy: string
  otherwise: string
  state: SpecState
}

type TestEvidence = { id: string; spec: string; result: string }

function testsBySpec(
  approvedWork: LastPhaseApproved | undefined
): TestEvidence[] {
  const payload = approvedWork?.records[TEST_VS_SPEC]

  if (!hasAnswers(payload)) {
    return []
  }

  const rawRows = tableOf(payload, testsTable.key)

  return prototypeTestsOf(payload).flatMap((test, index) => {
    const spec = textIn(rawRows[index], "spec")

    return spec !== "" && test.id !== ""
      ? [{ id: test.id, spec, result: test.result }]
      : []
  })
}

type CheckEvidence = { id: string; specs: string[]; result: string }

function designChecksBySpec(
  approvedWork: LastPhaseApproved | undefined
): CheckEvidence[] {
  const cad = approvedWork?.records[CAD_CLASH_DFMA]

  if (!hasAnswers(cad)) {
    return []
  }

  const rawDfma = tableOf(cad, "dfma")

  const results = dfmaResultsOf(cad, {
    records: { [PRELIM_LAYOUT]: approvedWork?.records[PRELIM_LAYOUT] },
    limits: limitsOf(approvedWork, "02C"),
  })

  return results.map((each, index) => ({
    id: each.id,
    specs: picksOf(textIn(rawDfma[index], "spec")),
    result: each.result,
  }))
}

export function specificationStateOf(
  tests: readonly { result: string }[],
  checks: readonly { result: string }[],
  otherwise: string
): SpecState {
  if (tests.some(({ result }) => result === TEST_FAIL || result === NOT_RUN)) {
    return NOT_MET
  }

  if (tests.length > 0 && tests.every(({ result }) => result === TEST_PASS)) {
    return SHOWN
  }

  if (tests.length > 0) {
    return NOT_MET
  }

  if (checks.length > 0) {
    return checks.every(({ result }) => result === DFMA_PASS) ? SHOWN : NOT_MET
  }

  return otherwise.trim() !== "" ? EXPLAINED : TO_EXPLAIN
}

export function specificationRowsOf(
  values: JsonObject | undefined,
  approvedWork: LastPhaseApproved | undefined
): SpecificationTraceRow[] {
  const master = approvedWork?.records[MASTER_SPEC]

  if (!hasAnswers(master)) {
    return []
  }

  const typedById = new Map(
    tableOf(values, specificationsTable.key).map((row) => [
      textIn(row, "id"),
      textIn(row, "otherwise"),
    ])
  )

  const tests = testsBySpec(approvedWork)
  const checks = designChecksBySpec(approvedWork)

  return tableOf(master, "specifications").flatMap((row) => {
    const id = textIn(row, "id")

    if (id === "") {
      return []
    }

    const matchingTests = tests.filter((each) => each.spec === id)
    const matchingChecks = checks.filter((each) => each.specs.includes(id))
    const otherwise = typedById.get(id) ?? ""

    const shownParts = [
      ...matchingTests.map((each) => `${each.id} ${each.result}`),
      ...matchingChecks.map((each) => `${each.id} ${each.result}`),
    ]

    return [
      {
        id,
        parameter: textIn(row, "parameter"),
        target: targetText(targetIn(row), textIn(row, "unit")),
        shownBy: shownParts.length > 0 ? shownParts.join("; ") : NOTHING,
        otherwise,
        state: specificationStateOf(matchingTests, matchingChecks, otherwise),
      },
    ]
  })
}

// ---- 3. Cross-phase audit (QA-01 to QA-05) ----

export type AuditOutcome = typeof PASS | typeof PENDING | typeof FAIL

type AuditFindings = {
  brokenCount: number
  brokenLinks: string
  openPointIds: string[]
  openPoints: string
}

export type AuditRow = AuditFindings & {
  id: AuditId
  check: string
  explanation: string
  missingOpenPoints: string[]
  result: AuditOutcome
}

const joinSentences = (sentences: readonly (string | undefined)[]) => {
  const present = sentences.filter((each): each is string => Boolean(each))

  return present.length > 0 ? present.join(" ") : NONE
}

function sameSpecTarget(current: JsonObject, kept: JsonObject): boolean {
  const now = targetIn(current)
  const then = targetIn(kept)

  return (
    now.comparison === then.comparison &&
    sameNumber(now.target, then.target) &&
    sameNumber(now.upTo, then.upTo) &&
    (now.targetText ?? "").trim() === (then.targetText ?? "").trim() &&
    textIn(current, "unit") === textIn(kept, "unit")
  )
}

function auditQa01(approvedWork: LastPhaseApproved | undefined): AuditFindings {
  const records = approvedWork?.records ?? {}
  const master = records[MASTER_SPEC]

  const hasConcepts =
    hasAnswers(records[CONCEPT_SYNTHESIS]) ||
    hasAnswers(records[BELIEVE_AND_PUGH]) ||
    hasAnswers(records[MORPH_MATRIX])

  if (!hasConcepts) {
    return {
      brokenCount: 0,
      brokenLinks: NONE,
      openPointIds: [],
      openPoints: NONE,
    }
  }

  const { winner } = judge({
    records,
    limits: limitsOf(approvedWork, "02B"),
  })

  if (!winner) {
    return {
      brokenCount: 1,
      brokenLinks: "No winning concept.",
      openPointIds: [],
      openPoints: NONE,
    }
  }

  if (!hasAnswers(master)) {
    return {
      brokenCount: 0,
      brokenLinks: NONE,
      openPointIds: [],
      openPoints: NONE,
    }
  }

  const specIds = new Set(
    tableOf(master, "specifications")
      .map((row) => textIn(row, "id"))
      .filter(Boolean)
  )

  const passedSpecs = new Set(
    testsBySpec(approvedWork)
      .filter(({ result }) => result === TEST_PASS)
      .map(({ spec }) => spec)
  )

  const gone: string[] = []
  const openPointIds: string[] = []

  for (const specId of winner.notMet) {
    if (!specIds.has(specId)) {
      gone.push(`${specId}, named by ${winner.id}`)
    } else if (!passedSpecs.has(specId)) {
      openPointIds.push(specId)
    }
  }

  return {
    brokenCount: gone.length,
    brokenLinks: joinSentences([namedProblem("Gone", gone).problem]),
    openPointIds: [...new Set(openPointIds)],
    openPoints: joinSentences([
      namedProblem("No test passes", openPointIds).problem,
    ]),
  }
}

function auditQa02(approvedWork: LastPhaseApproved | undefined): AuditFindings {
  const records = approvedWork?.records ?? {}
  const functionsScreen = records[FUNCTION_STRUCTURE]
  const organsScreen = records[ORGANS]
  const reqsScreen = records[CONSTR_REQS]
  const mathScreen = records[MATH_GROUPS]

  const hasFunctions = hasAnswers(functionsScreen)
  const hasOrgans = hasAnswers(organsScreen)
  const hasReqs = hasAnswers(reqsScreen)

  const functionIds = new Set([
    ...tableOf(functionsScreen, "functions").map((row) => textIn(row, "id")),
    ...tableOf(functionsScreen, "evokedFunctions").map((row) =>
      textIn(row, "id")
    ),
  ])

  const organIds = new Set(
    tableOf(organsScreen, "organs")
      .map((row) => textIn(row, "id"))
      .filter(Boolean)
  )

  const gone: string[] = []

  if (hasReqs && (hasFunctions || hasOrgans)) {
    for (const req of tableOf(reqsScreen, "requirements")) {
      const reqId = textIn(req, "id")

      for (const linkId of picksOf(textIn(req, "links"))) {
        const isOrgan = linkId.startsWith("ORG-")

        if (hasFunctions && hasOrgans) {
          if (!functionIds.has(linkId) && !organIds.has(linkId)) {
            gone.push(`${linkId}, named by ${reqId}`)
          }
        } else if (isOrgan && hasOrgans && !organIds.has(linkId)) {
          gone.push(`${linkId}, named by ${reqId}`)
        } else if (!isOrgan && hasFunctions && !functionIds.has(linkId)) {
          gone.push(`${linkId}, named by ${reqId}`)
        }
      }
    }
  }

  const unlinkedOrgans: string[] = []

  if (hasOrgans && hasReqs) {
    const linkedIds = new Set(
      tableOf(reqsScreen, "requirements").flatMap((row) =>
        picksOf(textIn(row, "links"))
      )
    )

    for (const id of organIds) {
      if (!linkedIds.has(id)) {
        unlinkedOrgans.push(id)
      }
    }
  }

  const ungroupedCalcs: string[] = []

  if (hasAnswers(mathScreen)) {
    const namedModels = new Set(
      tableOf(mathScreen, "groups").flatMap((row) =>
        picksOf(textIn(row, "models"))
      )
    )

    for (const row of tableOf(mathScreen, "calculations")) {
      const id = textIn(row, "id")

      if (id !== "" && !namedModels.has(id)) {
        ungroupedCalcs.push(id)
      }
    }
  }

  return {
    brokenCount: gone.length,
    brokenLinks: joinSentences([namedProblem("Gone", gone).problem]),
    openPointIds: [...new Set([...unlinkedOrgans, ...ungroupedCalcs])],
    openPoints: joinSentences([
      namedProblem("No requirement names", unlinkedOrgans).problem,
      namedProblem("In no group", ungroupedCalcs).problem,
    ]),
  }
}

function auditQa03(approvedWork: LastPhaseApproved | undefined): AuditFindings {
  const records = approvedWork?.records ?? {}
  const reqsScreen = records[CONSTR_REQS]
  const mathScreen = records[MATH_GROUPS]
  const defSpecScreen = records[DEFINITIVE_SPEC]
  const charterScreen = records[VV_CHARTER]
  const parityScreen = records[MESH_PARITY]

  const gone: string[] = []
  const changed: string[] = []

  if (hasAnswers(parityScreen) && hasAnswers(mathScreen)) {
    const currentCalcs = new Map(
      calculationsOf(mathScreen)
        .filter(({ id }) => id !== "")
        .map((each) => [each.id, each])
    )

    const hasCopy = Array.isArray(parityScreen.calculations)

    const keptCalcs = new Map(
      calculationsOf(parityScreen)
        .filter(({ id }) => id !== "")
        .map((each) => [each.id, each])
    )

    for (const row of tableOf(parityScreen, "parity")) {
      const parId = textIn(row, "id")
      const calcId = textIn(row, "calculation")

      if (calcId === "") {
        continue
      }

      const current = currentCalcs.get(calcId)

      if (!current) {
        gone.push(`${calcId}, named by ${parId}`)
      } else if (hasCopy) {
        const kept = keptCalcs.get(calcId)

        if (!kept || !sameNumber(current.result, kept.result)) {
          changed.push(calcId)
        }
      }
    }
  }

  if (hasAnswers(charterScreen) && hasAnswers(reqsScreen)) {
    const loadIds = new Set(
      tableOf(reqsScreen, "loads")
        .map((row) => textIn(row, "id"))
        .filter(Boolean)
    )

    for (const row of tableOf(charterScreen, "cases")) {
      const simId = textIn(row, "id")

      for (const loadId of picksOf(textIn(row, "loads"))) {
        if (!loadIds.has(loadId)) {
          gone.push(`${loadId}, named by ${simId}`)
        }
      }
    }
  }

  if (hasAnswers(charterScreen) && hasAnswers(defSpecScreen)) {
    const partIds = new Set(
      tableOf(defSpecScreen, "parts")
        .map((row) => textIn(row, "id"))
        .filter(Boolean)
    )

    for (const row of tableOf(charterScreen, "materials")) {
      const matId = textIn(row, "id")

      for (const partId of picksOf(textIn(row, "parts"))) {
        if (!partIds.has(partId)) {
          gone.push(`${partId}, named by ${matId}`)
        }
      }
    }
  }

  const uncoveredLoads: string[] = []

  if (hasAnswers(reqsScreen) && hasAnswers(charterScreen)) {
    const covered = new Set(
      tableOf(charterScreen, "cases").flatMap((row) =>
        picksOf(textIn(row, "loads"))
      )
    )

    for (const row of tableOf(reqsScreen, "loads")) {
      const id = textIn(row, "id")

      if (id !== "" && !covered.has(id)) {
        uncoveredLoads.push(id)
      }
    }
  }

  return {
    brokenCount: gone.length + new Set(changed).size,
    brokenLinks: joinSentences([
      namedProblem("Gone", gone).problem,
      namedProblem("Changed since", changed).problem,
    ]),
    openPointIds: [...new Set(uncoveredLoads)],
    openPoints: joinSentences([
      namedProblem("No load case covers", uncoveredLoads).problem,
    ]),
  }
}

function auditQa04(approvedWork: LastPhaseApproved | undefined): AuditFindings {
  const records = approvedWork?.records ?? {}
  const feaScreen = records[FEA_RESULTS]
  const bomScreen = records[MASTER_BOM]

  if (!hasAnswers(feaScreen) || !hasAnswers(bomScreen)) {
    return {
      brokenCount: 0,
      brokenLinks: NONE,
      openPointIds: [],
      openPoints: NONE,
    }
  }

  // Compare against the approved hotspots of P4 as they are now, not only the frozen
  // copy carried inside P5.
  const compared = simulationChangesOf({
    parts: tableOf(bomScreen, "parts"),
    changes: tableOf(bomScreen, "changes"),
    hotspots: tableOf(feaScreen, "hotspots"),
  })

  const liveIds = new Set(compared.hotspots.map(({ id }) => id))

  const gone = compared.rows
    .map(({ hotspot }) => hotspot)
    .filter((id) => id !== "" && !liveIds.has(id))

  return {
    brokenCount:
      new Set(gone).size +
      compared.missingHotspots.length +
      compared.notInPartsList.length,
    brokenLinks: joinSentences([
      namedProblem("Gone", gone).problem,
      namedProblem("No change recorded for", compared.missingHotspots).problem,
      namedProblem("Change not in the parts list", compared.notInPartsList)
        .problem,
    ]),
    openPointIds: [],
    openPoints: NONE,
  }
}

function auditQa05(approvedWork: LastPhaseApproved | undefined): AuditFindings {
  const records = approvedWork?.records ?? {}
  const master = records[MASTER_SPEC]
  const bomScreen = records[MASTER_BOM]
  const kitScreen = records[PROTO_KIT]
  const safetyScreen = records[BUILD_SAFETY]
  const testScreen = records[TEST_VS_SPEC]

  const gone: string[] = []
  const changed: string[] = []

  if (hasAnswers(bomScreen)) {
    const bomIds = new Set(
      tableOf(bomScreen, "parts")
        .map((row) => textIn(row, "id"))
        .filter(Boolean)
    )

    if (hasAnswers(kitScreen)) {
      for (const kit of tableOf(kitScreen, "kits")) {
        const kitId = textIn(kit, "id")

        for (const partId of picksOf(textIn(kit, "parts"))) {
          if (!bomIds.has(partId)) {
            gone.push(`${partId}, named by ${kitId}`)
          }
        }
      }
    }

    if (hasAnswers(safetyScreen)) {
      for (const dev of tableOf(safetyScreen, "deviations")) {
        const devId = textIn(dev, "id")
        const partId = textIn(dev, "part")

        if (partId !== "" && !bomIds.has(partId)) {
          gone.push(`${partId}, named by ${devId}`)
        }
      }
    }
  }

  if (hasAnswers(testScreen) && hasAnswers(master)) {
    const currentSpecs = new Map(
      tableOf(master, "specifications")
        .map((row): [string, JsonObject] => [textIn(row, "id"), row])
        .filter(([id]) => id !== "")
    )

    const hasCopy = Array.isArray(testScreen.specifications)

    const keptSpecs = new Map(
      tableOf(testScreen, "specifications")
        .map((row): [string, JsonObject] => [textIn(row, "id"), row])
        .filter(([id]) => id !== "")
    )

    for (const row of tableOf(testScreen, testsTable.key)) {
      const testId = textIn(row, "id")
      const specId = textIn(row, "spec")

      if (specId === "") {
        continue
      }

      const current = currentSpecs.get(specId)

      if (!current) {
        gone.push(`${specId}, named by ${testId}`)
      } else if (hasCopy) {
        const kept = keptSpecs.get(specId)

        if (!kept || !sameSpecTarget(current, kept)) {
          changed.push(specId)
        }
      }
    }
  }

  const unkittedParts: string[] = []

  if (hasAnswers(bomScreen) && hasAnswers(kitScreen)) {
    const kitted = new Set(
      tableOf(kitScreen, "kits").flatMap((row) => picksOf(textIn(row, "parts")))
    )

    for (const row of tableOf(bomScreen, "parts")) {
      const id = textIn(row, "id")

      if (id !== "" && !kitted.has(id)) {
        unkittedParts.push(id)
      }
    }
  }

  const openOrders: string[] = []

  if (hasAnswers(testScreen)) {
    for (const order of changeOrdersOf({
      [TEST_VS_SPEC]: testScreen,
      [BUILD_SAFETY]: safetyScreen,
    })) {
      if (!order.isClosed && order.id !== "") {
        openOrders.push(order.id)
      }
    }
  }

  return {
    brokenCount: gone.length + new Set(changed).size,
    brokenLinks: joinSentences([
      namedProblem("Gone", gone).problem,
      namedProblem("Changed since", changed).problem,
    ]),
    openPointIds: [...new Set([...unkittedParts, ...openOrders])],
    openPoints: joinSentences([
      namedProblem("In no kit", unkittedParts).problem,
      namedProblem("Still open", openOrders).problem,
    ]),
  }
}

const findingsByAudit: Record<
  AuditId,
  (approvedWork: LastPhaseApproved | undefined) => AuditFindings
> = {
  "QA-01": auditQa01,
  "QA-02": auditQa02,
  "QA-03": auditQa03,
  "QA-04": auditQa04,
  "QA-05": auditQa05,
}

export function auditResultOf({
  brokenCount,
  check,
  missingOpenPoints,
}: {
  brokenCount: number
  check: string
  missingOpenPoints: readonly string[]
}): AuditOutcome {
  if (brokenCount > 0) {
    return FAIL
  }

  if (check === FAIL) {
    return FAIL
  }

  if (check !== PASS) {
    return PENDING
  }

  return missingOpenPoints.length > 0 ? PENDING : PASS
}

export function auditRowsOf(
  values: JsonObject | undefined,
  approvedWork: LastPhaseApproved | undefined
): AuditRow[] {
  const saved = tableOf(values, auditsTable.key)

  return AUDIT_ROWS.map(({ id }) => {
    const row = saved.find((each) => textIn(each, "id") === id)

    const check = textIn(row, "check")
    const explanation = textIn(row, "explanation")
    const findings = findingsByAudit[id](approvedWork)

    const missingOpenPoints = findings.openPointIds.filter(
      (point) => !mentionsId(explanation, point)
    )

    return {
      id,
      check,
      explanation,
      ...findings,
      missingOpenPoints,
      result: auditResultOf({
        brokenCount: findings.brokenCount,
        check,
        missingOpenPoints,
      }),
    }
  })
}

// ---- Live values & wrong answers for 02G-P7.1 ----

// The totals that change when a phase is reopened or approved again, also with the same
// data.
export const parityStanding: readonly string[] = [
  deliverablesTable.key,
  "phasesVerified",
  "parity",
]

export function parityValues(
  values: JsonObject,
  { approvedWork }: Pick<GateWork, "approvedWork">
): JsonObject {
  const deliverables = deliverablesOf(approvedWork)
  const specs = specificationRowsOf(values, approvedWork)
  const audits = auditRowsOf(values, approvedWork)

  const verified = deliverables.filter(({ isVerified }) => isVerified).length
  const settled = specs.filter(({ state }) => state !== TO_EXPLAIN).length
  const notMet = specs.filter(({ state }) => state === NOT_MET).length
  const passed = audits.filter(({ result }) => result === PASS).length

  const brokenTotal = audits.reduce(
    (sum, { brokenCount }) => sum + brokenCount,
    0
  )

  const isParityVerified =
    verified === DELIVERABLE_PHASES.length &&
    settled === specs.length &&
    passed === AUDIT_ROWS.length

  return {
    [deliverablesTable.key]: deliverables.map(({ version, status }) => ({
      version,
      status,
    })),
    [specificationsTable.key]: specs.map(
      ({ id, parameter, target, shownBy, state }) => ({
        id,
        parameter,
        target,
        shownBy,
        state,
      })
    ),
    specsSettled: `${settled} of ${specs.length}`,
    specsNotMet: String(notMet),
    [auditsTable.key]: audits.map(({ brokenLinks, openPoints, result }) => ({
      brokenLinks,
      openPoints,
      result,
    })),
    phasesVerified: `${verified} of ${DELIVERABLE_PHASES.length}`,
    auditsPassed: `${passed} of ${AUDIT_ROWS.length}`,
    brokenLinksCount: String(brokenTotal),
    parity: isParityVerified ? PARITY_VERIFIED : PARITY_NOT_VERIFIED,
  }
}

export function parityProblems(
  values: JsonObject,
  { approvedWork }: Pick<GateWork, "approvedWork">
): FieldError[] {
  const specs = specificationRowsOf(values, approvedWork)
  const audits = auditRowsOf(values, approvedWork)

  return [
    ...specs.flatMap(({ state }, row) =>
      state === TO_EXPLAIN
        ? [
            {
              field: specificationsTable.key,
              row,
              column: "otherwise",
              message: EXPLAIN_SPEC,
            },
          ]
        : []
    ),
    ...audits.flatMap(
      ({ check, explanation, brokenCount, missingOpenPoints }, row) => {
        const errors: FieldError[] = []

        if (check === PASS && brokenCount > 0) {
          errors.push({
            field: auditsTable.key,
            row,
            column: "check",
            message: REPAIR_LINK_FIRST,
          })
        }

        if (check === PASS && missingOpenPoints.length > 0) {
          errors.push({
            field: auditsTable.key,
            row,
            column: "explanation",
            message: namedProblem(
              "Say something about each open point by its ID",
              missingOpenPoints
            ).problem!,
          })
        }

        if (check === FAIL && explanation === "") {
          errors.push({
            field: auditsTable.key,
            row,
            column: "explanation",
            message: SAY_WHAT_MUST_BE_DONE,
          })
        }

        return errors
      }
    ),
  ]
}

// A complete, passing set of answers for 02G-P7.1 given the approved work in force,
// for tests and seed helpers.
export function passingParityAnswers(
  approvedWork: LastPhaseApproved | undefined
): JsonObject {
  const specs = specificationRowsOf(undefined, approvedWork)
  const audits = auditRowsOf(undefined, approvedWork)

  return {
    [specificationsTable.key]: specs.map(({ id, state }) => ({
      id,
      ...(state === TO_EXPLAIN && {
        otherwise: "Verified against approved design records.",
      }),
    })),
    [auditsTable.key]: audits.map(({ openPointIds }, index) => ({
      ...AUDIT_ROWS[index]!,
      check: PASS,
      explanation:
        openPointIds.length > 0
          ? `${openPointIds.join(", ")}: verified and accounted for.`
          : "",
    })),
  }
}

// ---- 5. The three checks on the phase page (G-7.1, G-7.2, G-7.3) ----

const allPhasesVerified: GateCheck = {
  id: "G-7.1",
  check: "All six phases verified",
  screen: PARITY_INDEX,
  limits: [],
  needed: () => `${DELIVERABLE_PHASES.length} of ${DELIVERABLE_PHASES.length}`,
  run: ({ approvedWork }) => {
    const rows = deliverablesOf(approvedWork)

    const unverified = rows
      .filter(({ isVerified }) => !isVerified)
      .map(({ shortPhase }) => shortPhase)

    return {
      found: `${rows.length - unverified.length} of ${rows.length}`,
      ...namedProblem("Not verified", unverified),
    }
  },
}

const allSpecsSettled: GateCheck = {
  id: "G-7.2",
  check: "Every specification shown or explained",
  screen: PARITY_INDEX,
  limits: [],
  needed: () => "All settled",
  run: ({ records, approvedWork }) => {
    const rows = specificationRowsOf(records[PARITY_INDEX], approvedWork)

    const unexplained = rows
      .filter(({ state }) => state === TO_EXPLAIN)
      .map(({ id }) => id)

    return {
      found: `${rows.length - unexplained.length} of ${rows.length}`,
      ...namedProblem("To explain", unexplained),
    }
  },
}

const allAuditsPassed: GateCheck = {
  id: "G-7.3",
  check: "All five audits passed",
  screen: PARITY_INDEX,
  limits: [],
  needed: () => `${AUDIT_ROWS.length} of ${AUDIT_ROWS.length}`,
  run: ({ records, approvedWork }) => {
    const rows = auditRowsOf(records[PARITY_INDEX], approvedWork)

    const notPassed = rows
      .filter(({ result }) => result !== PASS)
      .map(({ id }) => id)

    return {
      found: `${rows.length - notPassed.length} of ${rows.length}`,
      ...namedProblem("Not passed", notPassed),
    }
  },
}

export const parityChecks: readonly GateCheck[] = [
  allPhasesVerified,
  allSpecsSettled,
  allAuditsPassed,
]
