import type { JsonObject } from "@imhogen/engine/db/schema"
import { picksOf } from "@imhogen/engine/fields/multi-pick"
import { NOT_AN_OPTION } from "@imhogen/engine/fields/own-rows"
import type { FieldError } from "@imhogen/engine/records/validate"

import { basisRows, basisRules, isRefused } from "@/lib/basis-parameters"
import { numberOf, textOf } from "@/lib/cell-values"
import {
  hoursIn,
  hoursProblems,
  isCompared,
  shownHours,
  sumsOfHours,
  varianceOf,
  type Hours,
} from "@/lib/closing-hours"
import {
  tableOf,
  type GateCheck,
  type GateUse,
  type GateWork,
  type LastPhaseApproved,
} from "@/lib/gate"
import { namedProblem } from "@/lib/named-problem"
import { handoffStatus, type HandoffsNow } from "@/lib/handoff-status"
import { isNeededOn } from "@/lib/needed-rows"
import { numberText } from "@/lib/project-limits"
import { upperProblems } from "@/lib/spec-targets"
import { REQS_AND_CONSTRAINTS, RESEARCH_VAULT } from "@/lib/tool-id"
import { approaches, PRIMARY } from "@/workbooks/04E/requirement-tables"
import { NEEDED, NOT_NEEDED, NOTHING } from "@/workbooks/04H/parity-tables"
import {
  BUILDS_ON,
  CHECKLIST_ROWS,
  checklistTable,
  designTargetsTable,
  handoffsTable,
  HOURS_ROWS,
  hoursTable,
  LIMITS,
  limitsTable,
  lineBasisTable,
  NEW_LINE,
  PRODUCT,
  RAW_FEED_RATE,
  YES,
} from "@/workbooks/04H/vault-tables"
import {
  AT_APPROVAL,
  DONE,
  OPEN,
  OPTIONAL,
  type ChecklistStatus,
} from "@/workbooks/closing-tables"

// The sums and rules of 04H-P8.3, for its page as it is typed, the server, the two checks
// of its phase, the PDF and the export.

type Work = LastPhaseApproved | undefined

type VaultAround = Pick<GateWork, "approvedWork"> & {
  handoffs?: HandoffsNow
}

// The earlier screens it reads from their approved version in force.
export const researchVaultApprovedScreens: readonly string[] = [
  REQS_AND_CONSTRAINTS,
  ...BUILDS_ON.map(({ tool }) => tool),
]

// Beside the picks under Builds on, which its definition names.
export const researchVaultUses: readonly GateUse[] = [
  {
    screen: RESEARCH_VAULT,
    tool: REQS_AND_CONSTRAINTS,
    field: approaches.field.key,
  },
]

// ---- The hours ----

type LoggedPhase = {
  short: string
  isNeeded: boolean
  cells: JsonObject
  hours: Hours
}

// With no approved work nobody knows what was skipped, so every row is needed.
function phasesOf(values: JsonObject | undefined, work: Work): LoggedPhase[] {
  const rows = tableOf(values, hoursTable.key)

  const road = (work?.phases ?? []).flatMap(({ workbook, skipped }) =>
    skipped ? [] : [workbook]
  )

  return HOURS_ROWS.map(({ short, needs }, index) => {
    const cells = rows[index] ?? {}

    return {
      short,
      isNeeded: road.length === 0 || isNeededOn(needs, road),
      cells,
      hours: hoursIn(cells),
    }
  })
}

const neededPhasesOf = (values: JsonObject | undefined, work: Work) =>
  phasesOf(values, work).filter(({ isNeeded }) => isNeeded)

const isLogged = ({ cells, hours }: LoggedPhase) =>
  isCompared(hours) &&
  textOf(cells.lesson) !== undefined &&
  textOf(cells.improvement) !== undefined

const notLogged = (values: JsonObject | undefined, work: Work) =>
  neededPhasesOf(values, work).filter((phase) => !isLogged(phase))

export function researchHoursTotals(
  values: JsonObject | undefined,
  work: Work
) {
  const sums = sumsOfHours(
    neededPhasesOf(values, work).map(({ hours }) => hours)
  )

  return {
    ...sums,
    estimatedHours: shownHours(sums.estimatedHours),
    actualHours: shownHours(sums.actualHours),
  }
}

// ---- The closing checklist ----

export const researchChecklistOf = (
  values: JsonObject | undefined,
  work: Work
): ChecklistStatus[] =>
  CHECKLIST_ROWS.map(({ id }) => {
    if (id === "ARC-04") {
      return OPTIONAL
    }

    if (work?.isFinished) {
      return DONE
    }

    if (id === "ARC-05") {
      return notLogged(values, work).length === 0 ? DONE : OPEN
    }

    return AT_APPROVAL
  })

// ---- The limits ----

// As the title sheet of the thesis says them (server/pdf/thesis-pdf.ts).
export const researchLimits: string[] = LIMITS.map(({ limit }) => limit)

// "SOL-01: GHS 245,000", the approach on Primary in the approved P5.1.
export function primaryCost(work: Work): string {
  const primary = tableOf(
    work?.records[REQS_AND_CONSTRAINTS],
    approaches.field.key
  ).find(({ selected }) => selected === PRIMARY)

  const id = textOf(primary?.id)
  const capex = numberOf(primary?.capex)

  return id === undefined || capex === undefined
    ? NOTHING
    : `${id}: GHS ${numberText(capex)}`
}

const notConfirmed = (values: JsonObject | undefined): string[] => {
  const rows = tableOf(values, limitsTable.key)

  return LIMITS.flatMap(({ id }, index) =>
    rows[index]?.confirmed === YES ? [] : [id]
  )
}

// ---- Live values ----

// They say where the project stands today, and no answer.
export const researchVaultStanding: readonly string[] = [
  checklistTable.key,
  handoffsTable.key,
]

const unitOf = new Map<string, string>(
  basisRows.map(({ parameter, unit }) => [parameter, unit])
)

export function researchVaultValues(
  values: JsonObject,
  { approvedWork, handoffs }: VaultAround
): JsonObject {
  const cost = primaryCost(approvedWork)

  return {
    [checklistTable.key]: researchChecklistOf(values, approvedWork).map(
      (status) => ({ status })
    ),
    [limitsTable.key]: LIMITS.map(({ id }) => ({
      about: id === "ACK-03" ? cost : NOTHING,
    })),
    [hoursTable.key]: phasesOf(values, approvedWork).map(
      ({ isNeeded, hours }) =>
        isNeeded
          ? { needed: NEEDED, ...varianceOf(hours) }
          : {
              needed: NOT_NEEDED,
              variance: NOTHING,
              variancePercent: NOTHING,
            }
    ),
    ...researchHoursTotals(values, approvedWork),
    [handoffsTable.key]: tableOf(values, handoffsTable.key).map((row) => ({
      status: handoffStatus(row, handoffs, approvedWork?.isFinished === true),
    })),
    [lineBasisTable.key]: tableOf(values, lineBasisTable.key).map(
      ({ parameter }): JsonObject => {
        const unit = unitOf.get(textOf(parameter) ?? "")

        return unit === undefined ? {} : { unit }
      }
    ),
  }
}

// ---- Wrong answers ----

export const NO_TARGET = "Add a target for this design below."

export const NO_FEED_RATE = "Add the raw feed rate of this line below."

export const THERE_ALREADY = "This parameter is there already."

// What a handoff must have in the table for its kind of project.
type Follows = {
  table: string
  isIt: (row: JsonObject) => boolean
  message: string
}

const follows = new Map<string, Follows>([
  [
    PRODUCT,
    {
      table: designTargetsTable.key,
      isIt: () => true,
      message: NO_TARGET,
    },
  ],
  [
    NEW_LINE,
    {
      table: lineBasisTable.key,
      isIt: ({ parameter }) => parameter === RAW_FEED_RATE,
      message: NO_FEED_RATE,
    },
  ],
])

function becomesProblems(values: JsonObject): FieldError[] {
  // Index each target table once by `for` ID for rows matching the rule.
  const matchedByKind = new Map<string, Set<string>>()

  for (const [kind, rule] of follows) {
    const ids = new Set<string>()

    for (const each of tableOf(values, rule.table)) {
      const target = textOf(each.for)

      if (target !== undefined && rule.isIt(each)) {
        ids.add(target)
      }
    }

    matchedByKind.set(kind, ids)
  }

  return tableOf(values, handoffsTable.key).flatMap(({ id, becomes }, row) => {
    const kind = textOf(becomes) ?? ""
    const rule = follows.get(kind)

    if (!rule) {
      return []
    }

    const handoffId = textOf(id)

    return handoffId !== undefined && matchedByKind.get(kind)!.has(handoffId)
      ? []
      : [
          {
            field: handoffsTable.key,
            row,
            column: "becomes",
            message: rule.message,
          },
        ]
  })
}

// The first pick of a handoff that is in no approved work now, such as one of a phase that
// was skipped after somebody had started it. Where nobody read that work nothing is said.
const buildsOnProblems = (values: JsonObject, work: Work): FieldError[] => {
  if (!work) {
    return []
  }

  const known = new Set(
    BUILDS_ON.flatMap(({ tool, field }) =>
      tableOf(work.records[tool], field).map(({ id }) => id)
    )
  )

  return tableOf(values, handoffsTable.key).flatMap(({ buildsOn }, row) =>
    picksOf(textOf(buildsOn) ?? "")
      .filter((pick) => !known.has(pick))
      .slice(0, 1)
      .map((pick) => ({
        field: handoffsTable.key,
        row,
        column: "buildsOn",
        message: `${pick} ${NOT_AN_OPTION}`,
      }))
  )
}

function lineBasisProblems(values: JsonObject): FieldError[] {
  const field = lineBasisTable.key
  const rows = tableOf(values, field)

  // The handoffs a value can still be for.
  const lines = new Set(
    tableOf(values, handoffsTable.key).flatMap(({ id, becomes }) =>
      becomes === NEW_LINE ? (textOf(id) ?? []) : []
    )
  )

  const seen = new Map<string, Set<string>>()

  return rows.flatMap((cells, row): FieldError[] => {
    const basis = basisRows.find(
      ({ parameter }) => parameter === cells.parameter
    )

    // An own parameter takes any number, and may be there under two names.
    if (!basis) {
      return []
    }

    const target = textOf(cells.for)
    const inLines = target !== undefined && lines.has(target)
    const seenForTarget = target !== undefined ? seen.get(target) : undefined
    const isThere = inLines && (seenForTarget?.has(basis.parameter) ?? false)

    if (target !== undefined) {
      if (seenForTarget) {
        seenForTarget.add(basis.parameter)
      } else {
        seen.set(target, new Set([basis.parameter]))
      }
    }

    const rule = basisRules[basis.id]

    return [
      ...(isThere
        ? [{ field, row, column: "parameter", message: THERE_ALREADY }]
        : []),
      ...(rule && isRefused(rule, cells.value)
        ? [{ field, row, column: "value", message: rule.message }]
        : []),
    ]
  })
}

export const researchVaultProblems = (
  values: JsonObject,
  { approvedWork }: VaultAround
): FieldError[] => [
  ...phasesOf(values, approvedWork).flatMap(({ isNeeded, cells }, row) =>
    isNeeded ? hoursProblems(cells, { field: hoursTable.key, row }) : []
  ),
  ...becomesProblems(values),
  ...buildsOnProblems(values, approvedWork),
  ...upperProblems(values, designTargetsTable.key),
  ...lineBasisProblems(values),
]

// ---- The two checks on the phase page (G-8.3, G-8.4) ----

const limitsConfirmed: GateCheck = {
  id: "G-8.3",
  check: "Limits of the research confirmed",
  screen: RESEARCH_VAULT,
  limits: [],
  needed: () => "All three on Yes",
  run: ({ records }) => {
    const missing = notConfirmed(records[RESEARCH_VAULT])

    return {
      found: `${LIMITS.length - missing.length} of ${LIMITS.length}`,
      ...namedProblem("Not confirmed", missing),
    }
  },
}

const everyPhaseLogged: GateCheck = {
  id: "G-8.4",
  check: "Hours logged",
  screen: RESEARCH_VAULT,
  limits: [],
  needed: () => "Every needed row",
  run: ({ records, approvedWork }) => {
    const { length } = neededPhasesOf(records[RESEARCH_VAULT], approvedWork)
    const missing = notLogged(records[RESEARCH_VAULT], approvedWork)

    return {
      found: `${length - missing.length} of ${length}`,
      ...namedProblem(
        "Not complete",
        missing.map(({ short }) => short)
      ),
    }
  },
}

export const researchVaultChecks: readonly GateCheck[] = [
  limitsConfirmed,
  everyPhaseLogged,
]

// A complete set of answers given the approved work in force, for tests.
export const passingResearchVaultAnswers = (work: Work): JsonObject => ({
  [limitsTable.key]: LIMITS.map((row) => ({ ...row, confirmed: YES })),
  [hoursTable.key]: phasesOf(undefined, work).map(({ isNeeded }, index) => ({
    phase: HOURS_ROWS[index]!.phase,
    ...(isNeeded && {
      lesson: "It took as long as we thought.",
      improvement: "Start a week earlier.",
      estimated: 10,
      actual: 10,
    }),
  })),
})
