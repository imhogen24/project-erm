import type { JsonObject, JsonValue } from "@imhogen/engine/db/schema"
import { picksOf } from "@imhogen/engine/fields/multi-pick"
import type { FieldError } from "@imhogen/engine/records/validate"
import { z } from "zod"

import type { Workbook } from "@/db/workbook-list"
import {
  tableOf,
  type ApprovedPhaseWork,
  type GateCheck,
  type GateUse,
  type GateWork,
  type LastPhaseApproved,
} from "@/lib/gate"
import { namedProblem } from "@/lib/named-problem"
import { isNeededOn } from "@/lib/needed-rows"
import {
  auditProblems,
  findingsOf,
  hasAnswers,
  judgedAudit,
  namedBy,
  openPoints,
  PARITY_NOT_VERIFIED,
  PASS,
  PENDING,
  phaseStatusOf,
  unnamed,
  type AuditFindings,
  type AuditOutcome,
  type JudgedAudit,
  type Naming,
  type PhaseStatus,
} from "@/lib/phase-audit"
import { rounded } from "@/lib/project-limits"
import { textIn } from "@/lib/proto-kit"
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
  RAW_TEST_DATA,
  REQS_AND_CONSTRAINTS,
  RESEARCH_AIMS,
  RESEARCH_PARITY,
  SEARCH_STRATEGY,
  SOURCE_SCREENING,
  SUBSYSTEMS_AND_TRL,
  TECH_REGISTRY,
} from "@/lib/tool-id"
import { rankingIn } from "@/workbooks/04D/comparison"
import { PRIMARY } from "@/workbooks/04E/requirement-tables"
import { REFUTED, verdictsOf } from "@/workbooks/04F/verdicts"
import {
  AUDITS,
  EARLIER_PHASES,
  NEEDED,
  NOT_NEEDED,
  NOTHING,
  phaseIndexTable,
  RESEARCH_AGREES,
  researchAuditsTable,
  SKIPPED,
  type AuditId,
} from "@/workbooks/04H/parity-tables"
import { REGISTER } from "@/workbooks/instrument-picks"

// Pure functions for 04H-P8.1 Parity & R&D Index: the phase index, the five cross-phase
// audits, the wrong-answer rules and the two gate checks (G-8.1, G-8.2). The page, the
// checks, submission, PDF and export all call these with the approved work in force.

export { AUDITS, NOT_NEEDED, RESEARCH_AGREES, SKIPPED }

// Every field of an earlier phase these functions read. The definition names none.
export const researchParityUses: readonly GateUse[] = (
  [
    [PROBLEM_FILTER, "gaps"],
    [RESEARCH_AIMS, "objectives"],
    [RESEARCH_AIMS, "questions"],
    [INVESTIGATION_PLAN, "objectives"],
    [INSTRUMENT_LOG, "instruments"],
    [SEARCH_STRATEGY, "reviews"],
    [SOURCE_SCREENING, "sources"],
    [EVIDENCE_AND_PRIOR_ART, "evidence"],
    [CRITERIA_AND_WEIGHTS, "boundaries"],
    [CRITERIA_AND_WEIGHTS, "criteria"],
    [TECH_REGISTRY, "alternatives"],
    [TECH_REGISTRY, "rawData"],
    [REQS_AND_CONSTRAINTS, "requirements"],
    [REQS_AND_CONSTRAINTS, "approaches"],
    [SUBSYSTEMS_AND_TRL, "gaps"],
    [DOE_PLAN, "factors"],
    [DOE_PLAN, "measures"],
    [DOE_PLAN, "derived"],
    [DOE_PLAN, "runs"],
    [DOE_PLAN, "levels"],
    [DOE_PLAN, "hypotheses"],
    [PRE_TEST, "checks"],
    [RAW_TEST_DATA, "log"],
    [RAW_TEST_DATA, "reached"],
    [RAW_TEST_DATA, "measured"],
    [ANALYSIS_AND_NCR, "ncrs"],
    [PROOF_AND_BOUNDARY, "criteria"],
    [PRE_TRIAL, "inspections"],
  ] as const
).map(([tool, field]) => ({ screen: RESEARCH_PARITY, tool, field }))

// Every earlier screen that 04H-P8.1 reads from its approved version in force.
export const researchParityApprovedScreens: readonly string[] = [
  ...new Set(researchParityUses.map(({ tool }) => tool)),
]

type Work = LastPhaseApproved | undefined

// With no approved work at all nobody knows what is needed, so everything is, and
// nothing of it can pass.
const isReadable = (work: Work) => (work?.phases.length ?? 0) > 0

const isNeeded = (needs: readonly Workbook[], work: Work) =>
  !isReadable(work) ||
  isNeededOn(
    needs,
    work!.phases.flatMap(({ workbook, skipped }) => (skipped ? [] : workbook))
  )

// ---- 1. Phase index ----

export type IndexedPhase = {
  short: string
  version: string
  status: PhaseStatus | typeof SKIPPED
  whySkipped: string
  // Whether it holds up the check: neither verified nor skipped with a reason.
  isMissing: boolean
}

// "P5: The idea is not feasible. The payback is longer than the machine lasts."
const whySkippedText = ({
  by,
  result,
  why = "",
}: NonNullable<ApprovedPhaseWork["skipped"]>) =>
  `${by}: ${result}. ${why}`.trim()

export const phaseIndexOf = (work: Work): IndexedPhase[] =>
  EARLIER_PHASES.map(({ workbook, short }) => {
    const found = work?.phases.find((phase) => phase.workbook === workbook)

    if (found?.skipped) {
      return {
        short,
        version: NOTHING,
        status: SKIPPED,
        whySkipped: whySkippedText(found.skipped),
        isMissing: !found.skipped.why,
      }
    }

    const { status, isVerified } = phaseStatusOf(found)

    return {
      short,
      version: found?.version === undefined ? NOTHING : String(found.version),
      status,
      whySkipped: NOTHING,
      isMissing: !isVerified,
    }
  })

const neededPhasesOf = (work: Work) =>
  phaseIndexOf(work).filter(({ status }) => status !== SKIPPED)

const verifiedIn = (phases: readonly IndexedPhase[]) =>
  phases.filter(({ status, isMissing }) => status !== SKIPPED && !isMissing)

// ---- 2. Cross-phase audit ----

type Table = { tool: string; table: string }

const QUESTIONS = { tool: RESEARCH_AIMS, table: "questions", prefix: "RQ-" }

const OBJECTIVES = { tool: RESEARCH_AIMS, table: "objectives", prefix: "OBJ-" }

const PROBLEM_GAPS = { tool: PROBLEM_FILTER, table: "gaps", prefix: "GAP-" }

const EVIDENCE = {
  tool: EVIDENCE_AND_PRIOR_ART,
  table: "evidence",
  prefix: "EVD-",
}

const BOUNDARIES = {
  tool: CRITERIA_AND_WEIGHTS,
  table: "boundaries",
  prefix: "BND-",
}

const CRITERIA = {
  tool: CRITERIA_AND_WEIGHTS,
  table: "criteria",
  prefix: "CRT-",
}

const OPTIONS = { tool: TECH_REGISTRY, table: "alternatives", prefix: "ALT-" }

const FEASIBILITY_GAPS = {
  tool: SUBSYSTEMS_AND_TRL,
  table: "gaps",
  prefix: "GAP-F",
}

const HYPOTHESES = { tool: DOE_PLAN, table: "hypotheses", prefix: "EXP-" }

const INSTRUMENTS = {
  tool: INSTRUMENT_LOG,
  table: "instruments",
  prefix: "INS-",
}

const isAnswered = (work: Work, tool: string) => hasAnswers(work?.records[tool])

const rowsOf = (work: Work, { tool, table }: Table) =>
  tableOf(work?.records[tool], table).filter((row) => textIn(row, "id") !== "")

const idsOf = (work: Work, of: Table) =>
  rowsOf(work, of).map((row) => textIn(row, "id"))

// Each row of a table with what one of its columns names.
const namingOf = (work: Work, of: Table, column: string): Naming[] =>
  rowsOf(work, of).map((row) => ({
    id: textIn(row, "id"),
    names: picksOf(textIn(row, column)),
  }))

type Source = Table & { prefix: string }

// "RQ-04, named by EXP-03" for each name that is in none of the tables it can come from. A
// table of a screen without answers says nothing, and a name of another kind is not asked.
function goneFrom(
  work: Work,
  sources: readonly Source[],
  naming: readonly Naming[]
): string[] {
  const known = sources.flatMap((source) =>
    isAnswered(work, source.tool)
      ? [{ prefix: source.prefix, ids: new Set(idsOf(work, source)) }]
      : []
  )

  return naming.flatMap(({ id, names }) =>
    names
      .filter((name) =>
        known.some(
          ({ prefix, ids }) => name.startsWith(prefix) && !ids.has(name)
        )
      )
      .map((name) => namedBy(name, id))
  )
}

function questionsAndLiterature(work: Work): AuditFindings {
  const later = [
    [{ tool: INVESTIGATION_PLAN, table: "objectives" }, "answers"],
    [{ tool: SEARCH_STRATEGY, table: "reviews" }, "answers"],
    [{ tool: SOURCE_SCREENING, table: "sources" }, "questions"],
    [EVIDENCE, "questions"],
  ] as const

  const naming = later.flatMap(([of, column]) => namingOf(work, of, column))
  const canCompare = later.some(([{ tool }]) => isAnswered(work, tool))

  return findingsOf(
    {
      named: [
        ["Gone", goneFrom(work, [QUESTIONS, OBJECTIVES, PROBLEM_GAPS], naming)],
      ],
    },
    [
      [
        "No later work names",
        openPoints(canCompare ? unnamed(idsOf(work, QUESTIONS), naming) : []),
      ],
    ]
  )
}

const REQUIREMENTS = { tool: REQS_AND_CONSTRAINTS, table: "requirements" }

const APPROACHES = { tool: REQS_AND_CONSTRAINTS, table: "approaches" }

// The approaches on Primary that name another option than the one that won. An option that
// is gone is a broken link already, and without a winner there is nothing to compare.
function notTheWinner(work: Work): string[] {
  const { winner } = rankingIn(work?.records ?? {})
  const options = new Set(idsOf(work, OPTIONS))

  return winner === undefined
    ? []
    : rowsOf(work, APPROACHES).flatMap((row) => {
        const option = textIn(row, "option")

        return row.selected === PRIMARY &&
          options.has(option) &&
          option !== winner.id
          ? [textIn(row, "id")]
          : []
      })
}

const comparisonAndFeasibility = (work: Work) =>
  findingsOf(
    {
      named: [
        [
          "Gone",
          [
            ...goneFrom(
              work,
              [OBJECTIVES, EVIDENCE, BOUNDARIES, CRITERIA],
              namingOf(work, REQUIREMENTS, "upstream")
            ),
            ...goneFrom(work, [OPTIONS], namingOf(work, APPROACHES, "option")),
          ],
        ],
      ],
    },
    [["Not the winner of P4", openPoints(notTheWinner(work))]]
  )

const amountOf = z.number().transform(rounded).nullable().catch(null)

// What its certificate says of an instrument.
const calibrationOf = (row: JsonObject): JsonValue[] => [
  textIn(row, "certificate"),
  textIn(row, "lastCal"),
  amountOf.parse(row.interval),
]

// The instruments whose certificate is no longer the one a later screen kept a copy of.
function recalibrated(work: Work, copiedBy: string): string[] {
  const now = new Map(
    rowsOf(work, INSTRUMENTS).map((row) => [textIn(row, "id"), row])
  )

  return rowsOf(work, { tool: copiedBy, table: REGISTER }).flatMap((copy) => {
    const id = textIn(copy, "id")
    const row = now.get(id)

    return row &&
      JSON.stringify(calibrationOf(row)) !== JSON.stringify(calibrationOf(copy))
      ? [id]
      : []
  })
}

// The gaps of P5 that were routed to a later phase and that nothing there names.
const gapsLeft = (
  work: Work,
  routedTo: "P6" | "P7",
  { tool }: Table,
  naming: readonly Naming[]
): string[] =>
  isAnswered(work, tool)
    ? unnamed(
        rowsOf(work, FEASIBILITY_GAPS).flatMap((row) =>
          row.status === `Routed to ${routedTo}` ? [textIn(row, "id")] : []
        ),
        naming
      )
    : []

function feasibilityAndExperiments(work: Work): AuditFindings {
  const hypotheses = namingOf(work, HYPOTHESES, "upstream")

  return findingsOf(
    {
      named: [
        [
          "Gone",
          [
            ...goneFrom(work, [QUESTIONS, FEASIBILITY_GAPS], hypotheses),
            ...goneFrom(
              work,
              [INSTRUMENTS],
              [
                ...namingOf(
                  work,
                  { tool: PRE_TEST, table: "checks" },
                  "instruments"
                ),
                ...namingOf(
                  work,
                  { tool: ANALYSIS_AND_NCR, table: "ncrs" },
                  "affected"
                ),
              ]
            ),
          ],
        ],
        ["Changed since", recalibrated(work, PRE_TEST)],
      ],
    },
    [
      [
        "No hypothesis names",
        openPoints(gapsLeft(work, "P6", HYPOTHESES, hypotheses)),
      ],
    ]
  )
}

function experimentsAndProof(work: Work): AuditFindings {
  const demonstrated = { tool: PROOF_AND_BOUNDARY, table: "criteria" }
  const criteria = namingOf(work, demonstrated, "refs")

  const inspections = namingOf(
    work,
    { tool: PRE_TRIAL, table: "inspections" },
    "instruments"
  )

  const inspectedWith = new Set(inspections.flatMap(({ names }) => names))

  const refuted = new Set(
    verdictsOf(work?.records ?? {}).flatMap(({ id, verdict }) =>
      verdict === REFUTED ? [id] : []
    )
  )

  return findingsOf(
    {
      named: [
        [
          "Gone",
          [
            ...goneFrom(work, [FEASIBILITY_GAPS, HYPOTHESES], criteria),
            ...goneFrom(work, [INSTRUMENTS], inspections),
          ],
        ],
        [
          "Changed since",
          recalibrated(work, PRE_TRIAL).filter((id) => inspectedWith.has(id)),
        ],
      ],
    },
    [
      [
        "No rig criterion names",
        openPoints(gapsLeft(work, "P7", demonstrated, criteria)),
      ],
      [
        "Refuted",
        criteria.flatMap(({ id: criterion, names }) =>
          names
            .filter((name) => refuted.has(name))
            .map((id) => ({ id, text: namedBy(id, criterion) }))
        ),
      ],
    ]
  )
}

const findingsByAudit: Record<AuditId, (work: Work) => AuditFindings> = {
  "QA-01": questionsAndLiterature,
  "QA-02": comparisonAndFeasibility,
  "QA-03": feasibilityAndExperiments,
  "QA-04": experimentsAndProof,
  // The team compares by hand.
  "QA-05": () => findingsOf({}),
}

export type ResearchAudit =
  | { id: AuditId; isNeeded: false }
  | ({ id: AuditId; isNeeded: true } & JudgedAudit)

export function researchAuditsOf(
  values: JsonObject | undefined,
  work: Work
): ResearchAudit[] {
  const saved = tableOf(values, researchAuditsTable.key)

  return AUDITS.map(({ row: { id }, needs }): ResearchAudit => {
    if (!isNeeded(needs, work)) {
      return { id, isNeeded: false }
    }

    const row = saved.find((each) => textIn(each, "id") === id)

    const judged = judgedAudit(findingsByAudit[id](work), {
      check: textIn(row, "check"),
      explanation: textIn(row, "explanation"),
    })

    // Nothing was compared, so nothing passed.
    const result: AuditOutcome =
      judged.result === PASS && !isReadable(work) ? PENDING : judged.result

    return { id, isNeeded: true, ...judged, result }
  })
}

const neededAuditsOf = (values: JsonObject | undefined, work: Work) =>
  researchAuditsOf(values, work).flatMap((audit) =>
    audit.isNeeded ? [audit] : []
  )

// ---- What the screen shows, and what is wrong with it ----

// The totals that change when a phase is reopened or approved again, also with the same
// data. They end no signature.
export const researchParityStanding: readonly string[] = [
  phaseIndexTable.key,
  "phasesVerified",
  "parity",
]

export function researchParityValues(
  values: JsonObject,
  { approvedWork }: Pick<GateWork, "approvedWork">
): JsonObject {
  const index = phaseIndexOf(approvedWork)
  const phases = neededPhasesOf(approvedWork)
  const verified = verifiedIn(phases)
  const audits = neededAuditsOf(values, approvedWork)
  const passed = audits.filter(({ result }) => result === PASS)

  return {
    [phaseIndexTable.key]: index.map(({ version, status, whySkipped }) => ({
      version,
      status,
      whySkipped,
    })),
    [researchAuditsTable.key]: researchAuditsOf(values, approvedWork).map(
      (audit) =>
        audit.isNeeded
          ? {
              needed: NEEDED,
              brokenLinks: audit.brokenLinks,
              openPoints: audit.openPoints,
              result: audit.result,
            }
          : {
              needed: NOT_NEEDED,
              brokenLinks: NOTHING,
              openPoints: NOTHING,
              result: NOT_NEEDED,
            }
    ),
    phasesVerified: `${verified.length} of ${phases.length}`,
    phasesSkipped: String(index.length - phases.length),
    auditsPassed: `${passed.length} of ${audits.length}`,
    brokenLinksCount: String(
      audits.reduce((sum, { brokenCount }) => sum + brokenCount, 0)
    ),
    parity:
      index.every(({ isMissing }) => !isMissing) &&
      passed.length === audits.length
        ? RESEARCH_AGREES
        : PARITY_NOT_VERIFIED,
  }
}

export const researchParityProblems = (
  values: JsonObject,
  { approvedWork }: Pick<GateWork, "approvedWork">
): FieldError[] =>
  researchAuditsOf(values, approvedWork).flatMap((audit, row) =>
    audit.isNeeded
      ? auditProblems(audit, { field: researchAuditsTable.key, row })
      : []
  )

// A complete, passing set of answers given the approved work in force, for tests and
// seed helpers.
export const passingResearchAnswers = (work: Work): JsonObject => ({
  [researchAuditsTable.key]: researchAuditsOf(undefined, work).map(
    (audit, index) => ({
      ...AUDITS[index]!.row,
      ...(audit.isNeeded && {
        check: PASS,
        explanation:
          audit.openPointIds.length > 0
            ? `${audit.openPointIds.join(", ")}: compared by hand, and right.`
            : "",
      }),
    })
  ),
})

// ---- The two checks on the phase page (G-8.1, G-8.2) ----

const everyPhaseVerified: GateCheck = {
  id: "G-8.1",
  check: "Every phase verified, or skipped with a reason",
  screen: RESEARCH_PARITY,
  limits: [],
  needed: () => "Every phase that is not skipped",
  run: ({ approvedWork }) => {
    const phases = neededPhasesOf(approvedWork)

    return {
      found: `${verifiedIn(phases).length} of ${phases.length}`,
      ...namedProblem(
        "Not verified",
        phaseIndexOf(approvedWork).flatMap(({ isMissing, short }) =>
          isMissing ? [short] : []
        )
      ),
    }
  },
}

const everyAuditPassed: GateCheck = {
  id: "G-8.2",
  check: "Cross-phase audits passed",
  screen: RESEARCH_PARITY,
  limits: [],
  needed: () => "Every needed audit on Pass",
  run: ({ records, approvedWork }) => {
    const audits = neededAuditsOf(records[RESEARCH_PARITY], approvedWork)

    const others = audits.flatMap(({ id, result }) =>
      result === PASS ? [] : [id]
    )

    return {
      found: `${audits.length - others.length} of ${audits.length}`,
      ...namedProblem("Not passed", others),
    }
  },
}

export const researchParityChecks: readonly GateCheck[] = [
  everyPhaseVerified,
  everyAuditPassed,
]
