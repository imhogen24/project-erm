import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"

import type { Workbook } from "@/db/workbook-list"
import { textOf } from "@/lib/cell-values"
import { controlVariablesOf, type ControlVariable } from "@/lib/control-limits"
import {
  calibrationOf,
  errorLimitOf,
  errorOf,
  type ApprovedFigures,
} from "@/lib/des-simulation"
import { basisValue, unitOperationsOf } from "@/lib/design-basis"
import { machinesOf } from "@/lib/equipment"
import { firstById } from "@/lib/first-by-id"
import {
  tableOf,
  type GateCheck,
  type GateUse,
  type GateWork,
  type LastPhaseApproved,
} from "@/lib/gate"
import { hazardsOf, HIGH_RISK_FROM, safetyLayersOf } from "@/lib/hazop"
import { tagOf, tagsIn } from "@/lib/instrument-tags"
import { instrumentsOf, pidSheetsOf } from "@/lib/instruments"
import { namedProblem } from "@/lib/named-problem"
import { isNeededOn } from "@/lib/needed-rows"
import {
  auditProblems,
  hasAnswers,
  joinSentences,
  judgedAudit,
  keptLimitsOf,
  PARITY_NOT_VERIFIED,
  PASS,
  PENDING,
  phaseStatusOf,
  VERIFIED,
  type AuditFindings,
  type AuditOutcome,
  type JudgedAudit,
  type PhaseStatus,
} from "@/lib/phase-audit"
import { figuresOf, stepsOf } from "@/lib/process-steps"
import { rounded } from "@/lib/project-limits"
import { textIn } from "@/lib/proto-kit"
import { timedLine } from "@/lib/timed-line"
import {
  CAPACITY_BASIS,
  CONTROL_LIMITS,
  DES_SIMULATION,
  DESIGN_BASIS,
  ENERGY_BALANCE,
  EQUIPMENT_SCHEDULE,
  HAZOP_MATRIX,
  INSTRUMENT_PID,
  MASS_BALANCE,
  PARAMS_AND_SAFETY,
  PROCESS_SEQUENCE,
  SAFETY_CLOSURE,
  SCOPE_AND_TWI,
  SITE_UTILITY_BALANCE,
  SPACE_SLP,
  TAG_PARITY,
  TIME_STUDY,
} from "@/lib/tool-id"
import { sopsOf } from "@/lib/work-instructions"
import { safetyChecksOf, settingsOf } from "@/lib/work-settings"
import {
  energyBalanceClosed,
  massBalanceClosed,
  streamsMatchBasis,
} from "@/workbooks/03C/gate"
import {
  peakPowerWithinSupply,
  peakWaterWithinSupply,
} from "@/workbooks/03D/gate"
import { hazopClosed, safetyLayersVerified } from "@/workbooks/03E/hazop-checks"
import { enoughChannels, tagsMatch } from "@/workbooks/03E/instrument-checks"
import { noCrossTraffic, simulationMatches } from "@/workbooks/03F/gate"
import { safetyVerified } from "@/workbooks/03G/gate"
import {
  AUDITS,
  EARLIER_PHASES,
  NEEDED,
  NOT_NEEDED,
  NOTHING,
  phaseIndexTable,
  TAGS_AGREE,
  tagAuditsTable,
  type AuditId,
} from "@/workbooks/03H/tag-tables"

// Pure functions for 03H-P8.1 Tag Parity & Index: the phase index, the five tag audits,
// the wrong-answer rules and the two gate checks (G-8.1, G-8.2). The page, the checks,
// submission, PDF and export all call these with the approved work in force.

export { AUDITS, NOT_NEEDED, TAGS_AGREE }

// Every earlier screen that 03H-P8.1 reads from its approved version in force.
export const tagParityApprovedScreens: readonly string[] = [
  PROCESS_SEQUENCE,
  CAPACITY_BASIS,
  TIME_STUDY,
  DESIGN_BASIS,
  MASS_BALANCE,
  ENERGY_BALANCE,
  EQUIPMENT_SCHEDULE,
  SITE_UTILITY_BALANCE,
  CONTROL_LIMITS,
  INSTRUMENT_PID,
  HAZOP_MATRIX,
  SAFETY_CLOSURE,
  SPACE_SLP,
  DES_SIMULATION,
  SCOPE_AND_TWI,
  PARAMS_AND_SAFETY,
]

// Every field of an earlier phase these functions read. The definition names none.
export const tagParityUses: readonly GateUse[] = (
  [
    [PROCESS_SEQUENCE, "steps"],
    [CAPACITY_BASIS, "stations"],
    [CAPACITY_BASIS, "shift"],
    [CAPACITY_BASIS, "breaks"],
    [CAPACITY_BASIS, "throughput"],
    [CAPACITY_BASIS, "batch"],
    [TIME_STUDY, "trials"],
    [TIME_STUDY, "oee"],
    [DESIGN_BASIS, "designBasis"],
    [DESIGN_BASIS, "unitOperations"],
    [MASS_BALANCE, "streams"],
    [ENERGY_BALANCE, "energyBalances"],
    [EQUIPMENT_SCHEDULE, "equipment"],
    [SITE_UTILITY_BALANCE, "powerFactor"],
    [SITE_UTILITY_BALANCE, "equipmentDemand"],
    [SITE_UTILITY_BALANCE, "otherConsumers"],
    [CONTROL_LIMITS, "variables"],
    [CONTROL_LIMITS, "interlocks"],
    [INSTRUMENT_PID, "instruments"],
    [INSTRUMENT_PID, "sheets"],
    [INSTRUMENT_PID, "channels"],
    [HAZOP_MATRIX, "hazards"],
    [SAFETY_CLOSURE, "layers"],
    [SPACE_SLP, "zones"],
    [SPACE_SLP, "pairs"],
    [DES_SIMULATION, "calibration"],
    [SCOPE_AND_TWI, "sops"],
    [SCOPE_AND_TWI, "steps"],
    [PARAMS_AND_SAFETY, "parameters"],
    [PARAMS_AND_SAFETY, "safety"],
  ] as const
).map(([tool, field]) => ({ screen: TAG_PARITY, tool, field }))

type Work = LastPhaseApproved | undefined

// The approved work holds the phases of the project's route and no others.
const routeOf = (work: Work): Workbook[] =>
  (work?.phases ?? []).map(({ workbook }) => workbook)

// With no approved work at all nobody knows what is needed, so everything is, and
// nothing of it can pass.
const isReadable = (work: Work) => routeOf(work).length > 0

const isNeeded = (needs: readonly Workbook[], work: Work) =>
  !isReadable(work) || isNeededOn(needs, routeOf(work))

// ---- 1. Phase index ----

export type IndexedPhase = {
  workbook: Workbook
  short: string
  version: string
  status: PhaseStatus | typeof NOT_NEEDED
}

export function phaseIndexOf(work: Work): IndexedPhase[] {
  return EARLIER_PHASES.map(({ workbook, short }) => {
    if (!isNeeded([workbook], work)) {
      return { workbook, short, version: NOTHING, status: NOT_NEEDED }
    }

    const found = work?.phases.find((phase) => phase.workbook === workbook)

    return {
      workbook,
      short,
      version: found?.version === undefined ? NOTHING : String(found.version),
      status: phaseStatusOf(found).status,
    }
  })
}

const neededPhasesOf = (work: Work) =>
  phaseIndexOf(work).filter(({ status }) => status !== NOT_NEEDED)

// ---- 2. Tag parity audit ----

const namedBy = (what: string, by: string) => `${what}, named by ${by}`

const idsOf = (rows: readonly { id: string }[]) =>
  rows.flatMap(({ id }) => (id === "" ? [] : [id]))

// Which of `ids` nobody in `naming` names.
const unnamed = (
  ids: readonly string[],
  naming: readonly { names: readonly string[] }[]
) => {
  const named = new Set(naming.flatMap(({ names }) => names))

  return ids.filter((id) => !named.has(id))
}

type Naming = { id: string; names: readonly string[] }

// "EQ-04, named by SOP-03" for each name that is not among `ids`.
const goneFrom = (ids: readonly string[], naming: readonly Naming[]) => {
  const known = new Set(ids)

  return naming.flatMap(({ id, names }) =>
    names.flatMap((name) => (known.has(name) ? [] : [namedBy(name, id)]))
  )
}

// The message of an earlier phase's own check, run again on its version in force with the
// limits kept then. Nothing when it passes, or for a screen without answers.
const failedChecks = (
  work: Work,
  workbook: Workbook,
  checks: readonly GateCheck[]
): string[] =>
  checks.flatMap((check) => {
    if (!hasAnswers(work?.records[check.screen])) {
      return []
    }

    return (
      check.run({
        records: work!.records,
        limits: keptLimitsOf(work, workbook),
      }).problem ?? []
    )
  })

// An open point: its ID, and what the sentence says of it.
type OpenPoint = { id: string; text?: string }

const openPoints = (ids: readonly string[]): OpenPoint[] =>
  ids.map((id) => ({ id }))

// Broken links name five at most. Open points name all, as the team must write each ID.
function findingsOf(
  broken: {
    named?: readonly [says: string, items: string[]][]
    failed?: string[]
  },
  open: readonly [says: string, points: OpenPoint[]][] = []
): AuditFindings {
  const { named = [], failed = [] } = broken

  return {
    brokenCount:
      named.reduce((sum, [, items]) => sum + new Set(items).size, 0) +
      failed.length,
    brokenLinks: joinSentences([
      ...named.map(([says, items]) => namedProblem(says, items).problem),
      ...failed,
    ]),
    openPointIds: [
      ...new Set(open.flatMap(([, points]) => points.map(({ id }) => id))),
    ],
    openPoints: joinSentences(
      open.map(([says, points]) =>
        points.length === 0
          ? undefined
          : `${says}: ${points.map(({ id, text }) => text ?? id).join(", ")}.`
      )
    ),
  }
}

const recordsOf = (work: Work) => work?.records ?? {}

const machineIdsIn = (work: Work) =>
  idsOf(machinesOf(recordsOf(work)[EQUIPMENT_SCHEDULE]))

const flowAndBalance = (work: Work) =>
  findingsOf({
    failed: failedChecks(work, "03C", [
      massBalanceClosed,
      streamsMatchBasis,
      energyBalanceClosed,
    ]),
  })

function balanceAndEquipment(work: Work): AuditFindings {
  const records = recordsOf(work)
  const basis = records[DESIGN_BASIS]
  const schedule = records[EQUIPMENT_SCHEDULE]
  const canCompare = hasAnswers(basis) && hasAnswers(schedule)
  // The rows of P3 themselves, never the copy P4 was built on.
  const units = canCompare ? idsOf(unitOperationsOf(basis)) : []

  const machines = canCompare
    ? machinesOf(schedule).map(({ id, units: names }) => ({ id, names }))
    : []

  return findingsOf({
    named: [
      ["Gone", goneFrom(units, machines)],
      ["No machine for", unnamed(units, machines)],
    ],
    failed: failedChecks(work, "03D", [
      peakPowerWithinSupply,
      peakWaterWithinSupply,
    ]),
  })
}

function equipmentAndDrawings(work: Work): AuditFindings {
  const records = recordsOf(work)
  const drawn = records[INSTRUMENT_PID]
  const limits = records[CONTROL_LIMITS]
  const canCompare = hasAnswers(records[EQUIPMENT_SCHEDULE])
  const machines = machineIdsIn(work)

  const byMachines = (rows: readonly { id: string; machines: string[] }[]) =>
    canCompare ? rows.map(({ id, machines: names }) => ({ id, names })) : []

  const instruments = byMachines(instrumentsOf(drawn, limits))
  const sheets = byMachines(pidSheetsOf(drawn))

  return findingsOf(
    {
      named: [
        [
          "Gone",
          goneFrom(machines, [
            ...byMachines(controlVariablesOf(limits)),
            ...instruments,
            ...sheets,
          ]),
        ],
        ["On no P&ID", hasAnswers(drawn) ? unnamed(machines, sheets) : []],
      ],
      failed: failedChecks(work, "03E", [tagsMatch, enoughChannels]),
    },
    [
      [
        "No instrument on",
        openPoints(hasAnswers(drawn) ? unnamed(machines, instruments) : []),
      ],
    ]
  )
}

const isMachineId = (id: string) => /^EQ-\d+$/.test(id)

function drawingsAndHazards(work: Work): AuditFindings {
  const records = recordsOf(work)
  const study = records[HAZOP_MATRIX]
  const canCompare = hasAnswers(records[EQUIPMENT_SCHEDULE])
  const machines = machineIdsIn(work)

  const hazards = canCompare
    ? hazardsOf(study).map(({ id, machines: names }) => ({ id, names }))
    : []

  // A safety layer names instruments and interlocks in the same cell.
  const layers = canCompare
    ? safetyLayersOf(records[SAFETY_CLOSURE]).map(({ id, tags }) => ({
        id,
        names: tags.filter(isMachineId),
      }))
    : []

  return findingsOf(
    {
      named: [["Gone", goneFrom(machines, [...hazards, ...layers])]],
      failed: failedChecks(work, "03E", [hazopClosed, safetyLayersVerified]),
    },
    [
      [
        "No hazard names",
        openPoints(hasAnswers(study) ? unnamed(machines, hazards) : []),
      ],
    ]
  )
}

// What the earlier phases approved for the rows of the calibration. A number that is
// missing gives none.
export function approvedFiguresIn(work: Work): ApprovedFigures {
  const records = recordsOf(work)

  if (routeOf(work).includes("03C")) {
    return { "CAL-01": basisValue(records[DESIGN_BASIS], "PDB-01") }
  }

  const { outputNow, longestCycle } = timedLine(records).figures
  const steps = stepsOf(records[PROCESS_SEQUENCE])

  return {
    "CAL-01": outputNow,
    "CAL-02": longestCycle?.value,
    // The times of no step add up to 0, which nobody measured.
    "CAL-04": steps.length > 0 ? figuresOf(steps).leadTime : undefined,
  }
}

function differingBaselines(work: Work): string[] {
  const approved = approvedFiguresIn(work)
  const limits = keptLimitsOf(work, "03F")

  return calibrationOf(recordsOf(work)[DES_SIMULATION], limits).rows.flatMap(
    ({ id, baseline }) => {
      const error = errorOf(approved[id], baseline)

      return baseline !== undefined &&
        error !== undefined &&
        error > rounded(errorLimitOf(limits))
        ? [id]
        : []
    }
  )
}

const sameNumber = (one: number | undefined, other: number | undefined) =>
  one === other ||
  (one !== undefined && other !== undefined && rounded(one) === rounded(other))

// As P7 uses a limit of P5: its target, up to its alarms, never its trips.
const sameLimit = (one: ControlVariable, other: ControlVariable) =>
  one.unit === other.unit &&
  sameNumber(one.target, other.target) &&
  sameNumber(one.lowAlarm, other.lowAlarm) &&
  sameNumber(one.highAlarm, other.highAlarm)

// Where people write tags in the text of a step or a safety row. Corrections of P7.3 are
// history.
const TAGGED_TEXTS: readonly [
  screen: string,
  table: string,
  columns: readonly string[],
][] = [
  [
    SCOPE_AND_TWI,
    "steps",
    ["step", "equipment", "keyPoint", "reason", "prevented"],
  ],
  [PARAMS_AND_SAFETY, "safety", ["hazard", "ppe", "isolation", "preStart"]],
]

// Every tag in those texts that the index of P5 does not have, once, with the rows that
// name it.
function tagsNotInIndex(work: Work): OpenPoint[] {
  const records = recordsOf(work)

  const index = new Set(
    instrumentsOf(records[INSTRUMENT_PID], records[CONTROL_LIMITS]).map(
      ({ tag }) => tag
    )
  )

  const rowsOfTag = new Map<string, string[]>()

  for (const [screen, table, columns] of TAGGED_TEXTS) {
    for (const row of tableOf(records[screen], table)) {
      const texts = columns.map((column) => textOf(row[column]) ?? "")

      for (const tag of tagsIn(texts.join("\n"))) {
        if (!index.has(tag)) {
          const named = rowsOfTag.get(tag) ?? []

          named.push(textIn(row, "id"))
          rowsOfTag.set(tag, named)
        }
      }
    }
  }

  return [...rowsOfTag].map(([id, rows]) => ({
    id,
    text: namedBy(id, rows.join(" and ")),
  }))
}

// What the work instructions say of the limits, instruments and hazards of P5. Only a new
// line has them.
function instructionsAndControls(work: Work) {
  const records = recordsOf(work)
  const settings = records[PARAMS_AND_SAFETY]

  if (!hasAnswers(records[CONTROL_LIMITS]) || !hasAnswers(settings)) {
    return { gone: [], changed: [], unused: [], unguarded: [], notInIndex: [] }
  }

  const limits = controlVariablesOf(records[CONTROL_LIMITS])
  // The limits as P7.2 held them when it was submitted.
  const held = firstById(controlVariablesOf(settings))
  const hazards = hazardsOf(records[HAZOP_MATRIX])

  const parameters = settingsOf(records).map(
    ({ id, variable, instruments }) => ({
      id,
      names: variable ? [variable] : [],
      // P5.2 takes a tag in small letters, and P7.2 keeps the pick as it was typed.
      instruments: instruments.map((name) => tagOf(name) ?? name),
    })
  )

  const guards = safetyChecksOf(records).map(({ id, hazards: names }) => ({
    id,
    names,
  }))

  const tags = instrumentsOf(
    records[INSTRUMENT_PID],
    records[CONTROL_LIMITS]
  ).flatMap(({ tag }) => tag ?? [])

  return {
    gone: [
      ...goneFrom(idsOf(limits), parameters),
      ...goneFrom(
        tags,
        parameters.map(({ id, instruments: names }) => ({ id, names }))
      ),
      ...goneFrom(idsOf(hazards), guards),
    ],
    changed: limits.flatMap((limit) => {
      const kept = held.get(limit.id)

      return kept && !sameLimit(limit, kept) ? [limit.id] : []
    }),
    unused: unnamed(idsOf(limits), parameters),
    unguarded: unnamed(
      idsOf(
        hazards.filter(({ initRisk }) => (initRisk ?? 0) >= HIGH_RISK_FROM)
      ),
      guards
    ),
    notInIndex: tagsNotInIndex(work),
  }
}

function layoutAndInstructions(work: Work): AuditFindings {
  const records = recordsOf(work)
  const isNewLine = routeOf(work).includes("03E")
  const scope = records[SCOPE_AND_TWI]

  // The machines of a new line, the stations of an existing one.
  const places = isNewLine
    ? machineIdsIn(work)
    : tableOf(records[CAPACITY_BASIS], "stations").flatMap(
        (row) => textOf(row.id) ?? []
      )

  const canCompare =
    hasAnswers(scope) &&
    hasAnswers(records[isNewLine ? EQUIPMENT_SCHEDULE : CAPACITY_BASIS])

  // One without a machine is about the whole line, and names none.
  const sops = canCompare
    ? sopsOf(scope).map(({ id, machines: names }) => ({ id, names }))
    : []

  const controls = isNewLine
    ? instructionsAndControls(work)
    : { gone: [], changed: [], unused: [], unguarded: [], notInIndex: [] }

  return findingsOf(
    {
      named: [
        ["Gone", [...goneFrom(places, sops), ...controls.gone]],
        ["Changed since", controls.changed],
        ["No parameter for", controls.unused],
      ],
      failed: [
        ...failedChecks(work, "03F", [noCrossTraffic, simulationMatches]),
        ...failedChecks(work, "03G", [safetyVerified]),
      ],
    },
    [
      ["In no SOP", openPoints(canCompare ? unnamed(places, sops) : [])],
      ["No safety check for", openPoints(controls.unguarded)],
      ["Not in the index", controls.notInIndex],
      [
        "Differs from the approved figure",
        openPoints(differingBaselines(work)),
      ],
    ]
  )
}

const findingsByAudit: Record<AuditId, (work: Work) => AuditFindings> = {
  "QA-01": flowAndBalance,
  "QA-02": balanceAndEquipment,
  "QA-03": equipmentAndDrawings,
  "QA-04": drawingsAndHazards,
  "QA-05": layoutAndInstructions,
}

export type TagAudit =
  | { id: AuditId; isNeeded: false }
  | ({ id: AuditId; isNeeded: true } & JudgedAudit)

export function tagAuditsOf(
  values: JsonObject | undefined,
  work: Work
): TagAudit[] {
  const saved = tableOf(values, tagAuditsTable.key)

  return AUDITS.map(({ row: { id }, needs }): TagAudit => {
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
  tagAuditsOf(values, work).flatMap((audit) => (audit.isNeeded ? [audit] : []))

// ---- What the screen shows, and what is wrong with it ----

// The totals that change when a phase is reopened or approved again, also with the same
// data. They end no signature.
export const tagParityStanding: readonly string[] = [
  phaseIndexTable.key,
  "phasesVerified",
  "parity",
]

export function tagParityValues(
  values: JsonObject,
  { approvedWork }: Pick<GateWork, "approvedWork">
): JsonObject {
  const index = phaseIndexOf(approvedWork)
  const phases = neededPhasesOf(approvedWork)
  const audits = neededAuditsOf(values, approvedWork)
  const verified = phases.filter(({ status }) => status === VERIFIED).length
  const passed = audits.filter(({ result }) => result === PASS).length

  return {
    [phaseIndexTable.key]: index.map(({ version, status }) => ({
      version,
      status,
    })),
    [tagAuditsTable.key]: tagAuditsOf(values, approvedWork).map((audit) =>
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
    phasesVerified: `${verified} of ${phases.length}`,
    phasesNotNeeded: String(index.length - phases.length),
    auditsPassed: `${passed} of ${audits.length}`,
    brokenLinksCount: String(
      audits.reduce((sum, { brokenCount }) => sum + brokenCount, 0)
    ),
    parity:
      verified === phases.length && passed === audits.length
        ? TAGS_AGREE
        : PARITY_NOT_VERIFIED,
  }
}

export const tagParityProblems = (
  values: JsonObject,
  { approvedWork }: Pick<GateWork, "approvedWork">
): FieldError[] =>
  tagAuditsOf(values, approvedWork).flatMap((audit, row) =>
    audit.isNeeded
      ? auditProblems(audit, { field: tagAuditsTable.key, row })
      : []
  )

// A complete, passing set of answers given the approved work in force, for tests and
// seed helpers.
export const passingTagAnswers = (work: Work): JsonObject => ({
  [tagAuditsTable.key]: tagAuditsOf(undefined, work).map((audit, index) => ({
    ...AUDITS[index]!.row,
    ...(audit.isNeeded && {
      check: PASS,
      explanation:
        audit.openPointIds.length > 0
          ? `${audit.openPointIds.join(", ")}: compared by hand, and right.`
          : "",
    }),
  })),
})

// ---- The two checks on the phase page (G-8.1, G-8.2) ----

const everyPhaseVerified: GateCheck = {
  id: "G-8.1",
  check: "Every phase of the route verified",
  screen: TAG_PARITY,
  limits: [],
  needed: () => "Every phase of the route",
  run: ({ approvedWork }) => {
    const phases = neededPhasesOf(approvedWork)

    const others = phases.flatMap(({ status, short }) =>
      status === VERIFIED ? [] : [short]
    )

    return {
      found: `${phases.length - others.length} of ${phases.length}`,
      ...namedProblem("Not verified", others),
    }
  },
}

const everyAuditPassed: GateCheck = {
  id: "G-8.2",
  check: "Tag parity audits passed",
  screen: TAG_PARITY,
  limits: [],
  needed: () => "Every needed audit on Pass",
  run: ({ records, approvedWork }) => {
    const audits = neededAuditsOf(records[TAG_PARITY], approvedWork)

    const others = audits.flatMap(({ id, result }) =>
      result === PASS ? [] : [id]
    )

    return {
      found: `${audits.length - others.length} of ${audits.length}`,
      ...namedProblem("Not passed", others),
    }
  },
}

export const tagParityChecks: readonly GateCheck[] = [
  everyPhaseVerified,
  everyAuditPassed,
]
