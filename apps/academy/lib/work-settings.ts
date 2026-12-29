import type { JsonObject } from "@imhogen/engine/db/schema"
import { picksOf } from "@imhogen/engine/fields/multi-pick"
import type { FieldError } from "@imhogen/engine/records/validate"

import { numberOf, textOf } from "@/lib/cell-values"
import { firstById } from "@/lib/first-by-id"
import { tableOf } from "@/lib/gate"
import { numberText, rounded } from "@/lib/project-limits"
import { inUnit } from "@/lib/spec-targets"
import { PARAMS_AND_SAFETY } from "@/lib/tool-id"
import type { Records } from "@/lib/work-instructions"
import { NOTHING } from "@/workbooks/03G/scope-tables"
import {
  copies,
  FROM_P5,
  OWN_LIMITS,
  parameters,
  safety,
} from "@/workbooks/03G/settings-tables"
import { HAZARDS } from "@/workbooks/03E/hazop-tables"
import { INSTRUMENTS } from "@/workbooks/03E/instrument-tables"
import { VARIABLES } from "@/workbooks/03E/tables"
import { rowStates, YES } from "@/workbooks/settled-tables"

// The settings a line is run at, and how its people are kept safe: what P7.2 works out as
// it is typed, what CHK-03 and CHK-04 read, and what later phases read. Pure functions of
// the saved answers, which hold what P5 says too.

type Payload = JsonObject | undefined

const PARAMETERS = parameters.field.key

const SAFETY = safety.field.key

export const NO_P5 = "This project has no P5. Choose Own limits."

export const PICK_LIMIT = "Pick a limit of P5."

export const NO_RANGE = "Add the lowest or the highest allowed."

export const OUT_OF_RANGE = "The target must lie within the allowed range."

export const NOT_ABOVE = "The highest must be above the lowest."

export const PICK_HAZARD = "Pick the hazard of P5 it guards against."

type Wrong = { column: string; message: string }

// The page does not get what the screen holds of P5 with its answers, so that comes with
// the saved screen.
const withCopies = (payload: Payload, records: Records): JsonObject => ({
  ...payload,
  ...Object.fromEntries(
    copies.map(({ key }) => [
      key,
      payload?.[key] ?? records[PARAMS_AND_SAFETY]?.[key] ?? [],
    ])
  ),
})

const amountOf = (value: JsonObject[string] | undefined) => {
  const amount = numberOf(value)

  return amount === undefined ? undefined : rounded(amount)
}

const picksIn = (row: JsonObject, column: string) =>
  picksOf(textOf(row[column]) ?? "")

const idsIn = (held: JsonObject, table: string, column = "id") =>
  tableOf(held, table).flatMap((row) => textOf(row[column]) ?? [])

const areKnown = (picks: readonly string[], known: ReadonlySet<string>) =>
  picks.length > 0 && picks.every((pick) => known.has(pick))

// ---- The settings ----

type Range = {
  name: string
  unit: string
  target?: number
  low?: number
  high?: number
}

const ownRange = (row: JsonObject): Range => ({
  name: textOf(row.name) ?? "",
  unit: textOf(row.unit) ?? "",
  target: amountOf(row.target),
  low: amountOf(row.lowest),
  high: amountOf(row.highest),
})

// Up to its alarms. A line is never run up to its trips.
const rangeOfP5 = (row: JsonObject | undefined): Range => ({
  name: textOf(row?.variable) ?? "",
  unit: textOf(row?.unit) ?? "",
  target: amountOf(row?.target),
  low: amountOf(row?.lowAlarm),
  high: amountOf(row?.highAlarm),
})

export const setpointText = ({ target, unit }: Omit<Range, "name">) =>
  target === undefined || unit === ""
    ? NOTHING
    : inUnit(numberText(target), unit)

export function rangeText({ low, high, unit }: Omit<Range, "name">): string {
  if (unit === "" || (low === undefined && high === undefined)) {
    return NOTHING
  }

  return low === undefined
    ? `At most ${inUnit(numberText(high!), unit)}`
    : high === undefined
      ? `At least ${inUnit(numberText(low), unit)}`
      : `${numberText(low)} to ${inUnit(numberText(high), unit)}`
}

// What is wrong with a range somebody typed, one message to a cell.
function ownProblems({ target, low, high }: Range): Wrong[] {
  if (low === undefined && high === undefined) {
    return [{ column: "highest", message: NO_RANGE }]
  }

  const isBelow = target !== undefined && high !== undefined && high < target

  return [
    ...(target !== undefined && low !== undefined && low > target
      ? [{ column: "lowest", message: OUT_OF_RANGE }]
      : []),
    ...(low !== undefined && high !== undefined && low === high
      ? [{ column: "highest", message: NOT_ABOVE }]
      : isBelow
        ? [{ column: "highest", message: OUT_OF_RANGE }]
        : low !== undefined && high !== undefined && low > high
          ? [{ column: "highest", message: NOT_ABOVE }]
          : []),
  ]
}

function parameterProblems(row: JsonObject, hasP5: boolean): Wrong[] {
  if (row.from === FROM_P5) {
    return !hasP5
      ? [{ column: "from", message: NO_P5 }]
      : textOf(row.variable) === undefined
        ? [{ column: "variable", message: PICK_LIMIT }]
        : []
  }

  return row.from === OWN_LIMITS ? ownProblems(ownRange(row)) : []
}

export type Setting = Range & {
  id: string
  // The ID of its SOP, "" for none.
  sop: string
  // The variable of P5 it is read from, by its ID.
  variable?: string
  // By their ISA tags. None for a row with limits of its own, which has a gauge.
  instruments: string[]
  gauge: string
  frequency: string
  isComplete: boolean
}

// Every parameter in its order. A pick of what is no longer on P7.1 or in P5 is no
// answer.
export function settingsOf(
  records: Records,
  payload: Payload = records[PARAMS_AND_SAFETY]
): Setting[] {
  const held = withCopies(payload, records)
  const variables = tableOf(held, VARIABLES)

  const variableById = firstById(
    variables.map((row) => ({ id: textOf(row.id) ?? "", row }))
  )

  const tags = new Set(idsIn(held, INSTRUMENTS, "tag"))
  const states = rowStates(parameters, held, records)

  return tableOf(held, PARAMETERS).map((row, index) => {
    const isOfP5 = row.from === FROM_P5
    const variable = isOfP5 ? textOf(row.variable) : undefined

    const range = isOfP5
      ? rangeOfP5(variableById.get(variable ?? "")?.row)
      : ownRange(row)

    const instruments = isOfP5 ? picksIn(row, "instruments") : []

    const hasRange =
      setpointText(range) !== NOTHING && rangeText(range) !== NOTHING

    return {
      ...range,
      id: textOf(row.id) ?? "",
      sop: textOf(row.sop) ?? "",
      variable,
      instruments,
      gauge: isOfP5 ? "" : (textOf(row.gauge) ?? ""),
      frequency: textOf(row.frequency) ?? "",
      isComplete:
        states[index]!.isFinished &&
        hasRange &&
        (!isOfP5 || areKnown(instruments, tags)) &&
        parameterProblems(row, variables.length > 0).length === 0,
    }
  })
}

// Which limits of P5 a complete parameter names and which none does, by their IDs.
// Nothing for a project with no P5.
export function limitsOfP5(
  records: Records,
  payload: Payload = records[PARAMS_AND_SAFETY]
): { all: string[]; unused: string[] } | undefined {
  const all = idsIn(withCopies(payload, records), VARIABLES)

  if (all.length === 0) {
    return undefined
  }

  const used = new Set(
    settingsOf(records, payload).flatMap(({ isComplete, variable }) =>
      isComplete && variable ? [variable] : []
    )
  )

  return { all, unused: all.filter((id) => !used.has(id)) }
}

// "8 of 8", or "-" with no P5.
export function limitsUsedText(records: Records, payload?: Payload): string {
  const limits = limitsOfP5(records, payload)

  return limits
    ? `${limits.all.length - limits.unused.length} of ${limits.all.length}`
    : NOTHING
}

// ---- The safety checks ----

const safetyProblems = (row: JsonObject, hasP5: boolean): Wrong[] =>
  hasP5 && picksIn(row, "hazards").length === 0
    ? [{ column: "hazards", message: PICK_HAZARD }]
    : []

export type SafetyCheck = {
  id: string
  // The ID of its SOP, "" for none.
  sop: string
  hazard: string
  ppe: string
  isolation: string
  // The hazards of P5 it guards against, by their IDs. None on an existing line.
  hazards: string[]
  isComplete: boolean
  // Complete and on Yes.
  isVerified: boolean
}

export function safetyChecksOf(
  records: Records,
  payload: Payload = records[PARAMS_AND_SAFETY]
): SafetyCheck[] {
  const held = withCopies(payload, records)
  const hasP5 = tableOf(held, VARIABLES).length > 0
  const known = new Set(idsIn(held, HAZARDS))
  const states = rowStates(safety, held, records)

  return tableOf(held, SAFETY).map((row, index) => {
    const hazards = picksIn(row, "hazards")

    const isComplete =
      states[index]!.isFinished &&
      (hazards.length === 0 ? !hasP5 : areKnown(hazards, known))

    return {
      id: textOf(row.id) ?? "",
      sop: textOf(row.sop) ?? "",
      hazard: textOf(row.hazard) ?? "",
      ppe: textOf(row.ppe) ?? "",
      isolation: textOf(row.isolation) ?? "",
      hazards,
      isComplete,
      isVerified: isComplete && row.verified === YES,
    }
  })
}

// ---- What the screen shows ----

export function settingsValues(
  payload: JsonObject,
  { records }: { records: Records }
): JsonObject {
  const settings = settingsOf(records, payload)
  const checks = safetyChecksOf(records, payload)
  const verified = checks.filter(({ isVerified }) => isVerified).length
  const complete = settings.filter(({ isComplete }) => isComplete).length

  return {
    [PARAMETERS]: settings.map((setting) => ({
      setpoint: setpointText(setting),
      range: rangeText(setting),
    })),
    [parameters.count.key]: `${complete} of ${settings.length}`,
    limitsUsed: limitsUsedText(records, payload),
    [safety.count.key]: `${verified} of ${checks.length}`,
    openGaps: String(checks.length - verified),
  }
}

export function settingsProblems(
  payload: JsonObject,
  { records }: { records: Records }
): FieldError[] {
  const hasP5 = tableOf(withCopies(payload, records), VARIABLES).length > 0

  const inTable = (
    field: string,
    problemsIn: (row: JsonObject, hasP5: boolean) => Wrong[]
  ) =>
    tableOf(payload, field).flatMap((row, index) =>
      problemsIn(row, hasP5).map((wrong) => ({ field, row: index, ...wrong }))
    )

  return [
    ...inTable(PARAMETERS, parameterProblems),
    ...inTable(SAFETY, safetyProblems),
  ]
}
