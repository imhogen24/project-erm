import type { JsonObject, JsonValue } from "@imhogen/engine/db/schema"
import { idOfOption, picksOf } from "@imhogen/engine/fields/multi-pick"
import { ownRowOptions } from "@imhogen/engine/fields/own-rows"
import type { FieldError } from "@imhogen/engine/records/validate"
import type { TableField } from "@imhogen/engine/tools/define-tool"

import { numberOf, textOf } from "@/lib/cell-values"
import { interlocksOf } from "@/lib/control-limits"
import { EQUIPMENT } from "@/lib/equipment"
import { finishedRows } from "@/lib/finished-rows"
import { tableOf, type GateWork } from "@/lib/gate"
import { isOffered } from "@/lib/mass-balance"
import { isRowStarted } from "@/lib/started-rows"
import {
  CONTROL_LIMITS,
  EQUIPMENT_SCHEDULE,
  HAZOP_MATRIX,
  INSTRUMENT_PID,
  SAFETY_CLOSURE,
} from "@/lib/tool-id"
import {
  CLOSED,
  CRITICAL,
  HAZARDS,
  hazardsTable,
  HIGH,
  IN_REVIEW,
  layersTable,
  LOW,
  MEDIUM,
  NOT_YET,
  PASSED,
  PENDING,
  PHASE_SUMMARY,
  SIS_LAYERS,
  VERIFIED,
  type RiskTier,
} from "@/workbooks/03E/hazop-tables"
import {
  INSTRUMENTS,
  MACHINES,
  NOTHING,
} from "@/workbooks/03E/instrument-tables"
import { YES } from "@/workbooks/settled-tables"

export {
  HAZARDS,
  HIGH,
  IN_REVIEW,
  NOT_YET,
  PASSED,
  PENDING,
  PHASE_SUMMARY,
  SIS_LAYERS,
}

// The hazards of a new line (P5.3) and its verified safety layers (P5.4): what the
// screens work out as they are typed, what CHK-07 and CHK-08 read, and what later
// phases (layout, work instructions, closing audit) read from saved answers alone.

type Payload = JsonObject | undefined

export const CLOSE_HIGH_RISK =
  "This risk is still High or Critical. Reduce it to 9 or less before you close it."

export const WORSE_SEVERITY =
  "A safeguard cannot make it worse. Pick at most the initial severity."

export const WORSE_LIKELIHOOD =
  "A safeguard cannot make it worse. Pick at most the initial likelihood."

export const HIGH_RISK_FROM = 10

const idOf = (row: JsonObject) => textOf(row.id) ?? ""

const picksIn = (row: JsonObject, column: string) =>
  picksOf(textOf(row[column]) ?? "")

// A score of 1 to 5, stored as text ("1" to "5") or a whole number.
export function scoreOf(value: JsonValue | undefined): number | undefined {
  const numeric = numberOf(value)
  const written = numeric !== undefined ? String(numeric) : (textOf(value) ?? "")

  if (!/^[1-5]$/.test(written)) {
    return undefined
  }

  return Number(written)
}

export function riskScoreOf(
  severity: JsonValue | undefined,
  likelihood: JsonValue | undefined
): number | undefined {
  const s = scoreOf(severity)
  const l = scoreOf(likelihood)

  return s !== undefined && l !== undefined ? s * l : undefined
}

export function riskTierOf(risk: number | undefined): RiskTier | undefined {
  if (risk === undefined || risk < 1 || risk > 25) {
    return undefined
  }

  if (risk <= 4) {
    return LOW
  }

  if (risk <= 9) {
    return MEDIUM
  }

  if (risk <= 14) {
    return HIGH
  }

  return CRITICAL
}

// What is wrong with the scores and status of one hazard row, by its column.
export function hazopProblemsIn(
  row: JsonObject
): { column: string; message: string }[] {
  const initS = scoreOf(row.initS)
  const initL = scoreOf(row.initL)
  const resS = scoreOf(row.resS)
  const resL = scoreOf(row.resL)
  const resRisk = riskScoreOf(row.resS, row.resL)

  return [
    ...(initS !== undefined && resS !== undefined && resS > initS
      ? [{ column: "resS", message: WORSE_SEVERITY }]
      : []),
    ...(initL !== undefined && resL !== undefined && resL > initL
      ? [{ column: "resL", message: WORSE_LIKELIHOOD }]
      : []),
    ...(row.status === CLOSED &&
    resRisk !== undefined &&
    resRisk >= HIGH_RISK_FROM
      ? [{ column: "status", message: CLOSE_HIGH_RISK }]
      : []),
  ]
}

export const hazopProblems = (payload: JsonObject): FieldError[] =>
  tableOf(payload, HAZARDS).flatMap((row, index) =>
    hazopProblemsIn(row).map((problem) => ({
      field: HAZARDS,
      row: index,
      ...problem,
    }))
  )

export type Hazard = {
  id: string
  node: string
  // The machines it is on, by their IDs on P4.1. Empty for the whole line.
  machines: string[]
  deviation: string
  causeConsequence: string
  initS: number | undefined
  initL: number | undefined
  initRisk: number | undefined
  initTier: RiskTier | undefined
  safeguard: string
  resS: number | undefined
  resL: number | undefined
  resRisk: number | undefined
  resTier: RiskTier | undefined
  status: string
  // Every required cell answered, with residual scores no worse than initial ones.
  isComplete: boolean
  // Complete and on Closed.
  isClosed: boolean
}

const withTextPicks = (
  table: TableField,
  columns: readonly string[]
): TableField => ({
  ...table,
  columns: table.columns.map((column) =>
    columns.includes(column.key)
      ? {
          key: column.key,
          label: column.label,
          required: column.required,
          type: "text",
        }
      : column
  ),
})

// Every row of the HAZOP register, in its order, also one nobody has written in.
export function hazardsOf(payload: Payload): Hazard[] {
  const rows = tableOf(payload, HAZARDS)
  const finished = finishedRows(withTextPicks(hazardsTable, ["machines"]), payload)

  return rows.map((row, index) => {
    const initS = scoreOf(row.initS)
    const initL = scoreOf(row.initL)
    const resS = scoreOf(row.resS)
    const resL = scoreOf(row.resL)
    const initRisk = riskScoreOf(row.initS, row.initL)
    const resRisk = riskScoreOf(row.resS, row.resL)
    const status = textOf(row.status) ?? ""

    const worseSafeguard =
      (initS !== undefined && resS !== undefined && resS > initS) ||
      (initL !== undefined && resL !== undefined && resL > initL)

    const isComplete = finished[index]! && !worseSafeguard

    return {
      id: idOf(row),
      node: textOf(row.node) ?? "",
      machines: picksIn(row, "machines"),
      deviation: textOf(row.deviation) ?? "",
      causeConsequence: textOf(row.causeConsequence) ?? "",
      initS,
      initL,
      initRisk,
      initTier: riskTierOf(initRisk),
      safeguard: textOf(row.safeguard) ?? "",
      resS,
      resL,
      resRisk,
      resTier: riskTierOf(resRisk),
      status,
      isComplete,
      isClosed: isComplete && status === CLOSED,
    }
  })
}

// What P5.3 works out as it is typed.
export function hazopValues(payload: JsonObject): JsonObject {
  const rows = tableOf(payload, HAZARDS)
  const all = hazardsOf(payload)

  const started = all.filter((_, index) =>
    isRowStarted(hazardsTable, rows[index]!, index)
  )

  const severities = started.flatMap(({ resS }) =>
    resS === undefined ? [] : [resS]
  )

  return {
    [HAZARDS]: all.map(({ initRisk, initTier, resRisk, resTier }) => ({
      initRisk: initRisk === undefined ? NOTHING : String(initRisk),
      initTier: initTier ?? NOTHING,
      resRisk: resRisk === undefined ? NOTHING : String(resRisk),
      resTier: resTier ?? NOTHING,
    })),
    hazardsCount: String(started.length),
    initHighCritical: String(
      started.filter(
        ({ initRisk }) => initRisk !== undefined && initRisk >= HIGH_RISK_FROM
      ).length
    ),
    resHighCritical: String(
      started.filter(
        ({ resRisk }) => resRisk !== undefined && resRisk >= HIGH_RISK_FROM
      ).length
    ),
    maxResSeverity:
      severities.length === 0 ? NOTHING : String(Math.max(...severities)),
    notClosed: String(
      started.filter(({ status }) => status !== CLOSED).length
    ),
  }
}

export type SafetyLayer = {
  id: string
  requirement: string
  // Hazard IDs from P5.3.
  hazards: string[]
  // ISA tags from P5.2, interlock IDs from P5.1, or machine IDs from P4.1.
  tags: string[]
  method: string
  isPidSynced: boolean
  // Student roles, such as CA.
  owners: string[]
  targetDate: string
  status: string
  isComplete: boolean
  // Complete, and on Verified.
  isVerified: boolean
  // Complete, on the P&ID, and Verified.
  isClosed: boolean
}

const isDescribed = (value: string) =>
  value !== "" && value.toUpperCase() !== "N/A"

function offeredMachines(records: GateWork["records"]): string[] | undefined {
  const p52 = records[INSTRUMENT_PID]

  if (p52?.[MACHINES] !== undefined) {
    return ownRowOptions(
      [{ field: MACHINES, column: "id", describedBy: "name" }],
      p52
    )
      .filter(isOffered)
      .map(idOfOption)
  }

  const p41 = records[EQUIPMENT_SCHEDULE]

  if (p41?.[EQUIPMENT] !== undefined) {
    return ownRowOptions(
      [{ field: EQUIPMENT, column: "id", describedBy: "name" }],
      p41
    )
      .filter(isOffered)
      .map(idOfOption)
  }

  return undefined
}

// Every row of the SIS & P&ID feedback verification table, in its order, also one
// nobody has written in. With `records`, picked hazards and tags are checked against
// the other screens of the phase; without it, any pick counts as answered (for later
// phases reading locked answers).
export function safetyLayersOf(
  payload: Payload,
  records?: GateWork["records"]
): SafetyLayer[] {
  const rows = tableOf(payload, SIS_LAYERS)

  const finished = finishedRows(
    withTextPicks(layersTable, ["hazards", "tags"]),
    payload
  )

  const knownHazards = records
    ? new Set(
        hazardsOf(records[HAZOP_MATRIX]).flatMap(({ id, deviation }) =>
          id !== "" && isDescribed(deviation) ? [id] : []
        )
      )
    : undefined

  const knownTags = records
    ? new Set([
        ...tableOf(records[INSTRUMENT_PID], INSTRUMENTS).flatMap((row) => {
          const tag = textOf(row.tag) ?? ""
          const description = textOf(row.description) ?? ""

          return tag !== "" && isDescribed(description) ? [tag] : []
        }),
        ...interlocksOf(records[CONTROL_LIMITS]).flatMap(({ id, name }) =>
          id !== "" && isDescribed(name) ? [id] : []
        ),
        ...(offeredMachines(records) ?? []),
      ])
    : undefined

  const hasMachines = records ? offeredMachines(records) !== undefined : false

  return rows.map((row, index) => {
    const hazards = picksIn(row, "hazards")
    const tags = picksIn(row, "tags")
    const isPidSynced = row.pidSynced === YES
    const status = textOf(row.status) ?? ""

    const validHazards =
      knownHazards === undefined ||
      (hazards.length > 0 && hazards.every((pick) => knownHazards.has(pick)))

    const validTags =
      knownTags === undefined ||
      (tags.length > 0 &&
        tags.every(
          (pick) =>
            knownTags.has(pick) || (!hasMachines && /^EQ-\d+$/.test(pick))
        ))

    const isComplete = finished[index]! && validHazards && validTags

    return {
      id: idOf(row),
      requirement: textOf(row.requirement) ?? "",
      hazards,
      tags,
      method: textOf(row.method) ?? "",
      isPidSynced,
      owners: picksIn(row, "owner"),
      targetDate: textOf(row.targetDate) ?? "",
      status,
      isComplete,
      isVerified: isComplete && status === VERIFIED,
      isClosed: isComplete && isPidSynced && status === VERIFIED,
    }
  })
}

// Still High or Critical (10 or more) after its safeguard.
export const isStillHigh = ({ resRisk }: Pick<Hazard, "resRisk">) =>
  resRisk !== undefined && resRisk >= HIGH_RISK_FROM

// Complete, and not on Closed.
export const isLeftOpen = ({
  isComplete,
  status,
}: Pick<Hazard, "isComplete" | "status">) => isComplete && status !== CLOSED

// Hazards whose initial risk is High or Critical (10 or more) and that no safety check of
// P7.2 names, by their IDs.
export const unguardedHazardsOf = (
  hazards: readonly Pick<Hazard, "id" | "initRisk">[],
  checks: readonly { hazards: readonly string[] }[]
): string[] => {
  const named = new Set(checks.flatMap(({ hazards: names }) => names))

  return hazards.flatMap(({ id, initRisk }) =>
    id !== "" && (initRisk ?? 0) >= HIGH_RISK_FROM && !named.has(id) ? [id] : []
  )
}

// Hazards whose initial risk is High or Critical (10 or more) and that are named by
// no complete, P&ID-synced, Verified safety layer on P5.4.
export function uncoveredHazardsOf(
  hazards: readonly Hazard[],
  layers: readonly SafetyLayer[]
): string[] {
  const covered = new Set(
    layers.flatMap(({ hazards: linked, isClosed }) => (isClosed ? linked : []))
  )

  return hazards.flatMap(({ id, initRisk }) =>
    id !== "" &&
    initRisk !== undefined &&
    initRisk >= HIGH_RISK_FROM &&
    !covered.has(id)
      ? [id]
      : []
  )
}

// The texts of P5.3 and P5.4 that may name instrument tags, each labelled by its row ID.
export const hazopTagTexts = (payload: Payload) =>
  hazardsOf(payload).flatMap(({ id, causeConsequence, safeguard }) =>
    [causeConsequence, safeguard].map((text) => ({ name: id, text }))
  )

export const safetyLayerTagTexts = (payload: Payload) =>
  safetyLayersOf(payload).flatMap(({ id, requirement, method }) =>
    [requirement, method].map((text) => ({ name: id, text }))
  )

export const safetyTagTexts = (records: GateWork["records"]) => [
  ...hazopTagTexts(records[HAZOP_MATRIX]),
  ...safetyLayerTagTexts(records[SAFETY_CLOSURE]),
]
