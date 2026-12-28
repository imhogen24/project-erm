import type { JsonObject } from "@imhogen/engine/db/schema"
import {
  gridCellKey,
  gridNumber,
  itemGridOf,
  workedKeyOf,
} from "@imhogen/engine/fields/item-grid"
import type { FieldError } from "@imhogen/engine/records/validate"

import { resultText } from "@/lib/calculations"
import { finishedRows } from "@/lib/finished-rows"
import { withFollowedRows } from "@/lib/followed-rows"
import { tableOf, type GateWork } from "@/lib/gate"
import { rounded } from "@/lib/project-limits"
import { DOE_PLAN, RAW_TEST_DATA } from "@/lib/tool-id"

import {
  instrumentsIn,
  notCalibrated,
  uncalibratedOn,
  type Register,
} from "../instrument-picks"
import {
  derived,
  factors,
  FIXED_CONTROL,
  inputsOf,
  KINDS,
  LEVEL,
  measures,
  numberOf,
  textOf,
} from "./doe-tables"
import { plannedRuns, runType } from "./doe-values"
import {
  DERIVED,
  EXCLUDED,
  FLAGGED,
  log,
  MEASURED,
  REACHED,
  TESTING_LOCK,
  VALID,
} from "./run-log-table"
import {
  TESTING_CLEARED,
  TESTING_ON_HOLD,
  testingClearance,
} from "./testing-clearance"

// What the app works out on P6.3 and what is wrong in it: pure functions of its answers and
// of the plan. The screen shows them as people type, CHK-05 works them out again, and P6.4
// reads the runs with them. None of it is stored.

const NOTHING = "-"

// What a save is refused with while testing is on hold.
export const NOT_CLEARED = "Testing is not cleared. Finish P6.1 and P6.2 first."

const REQUIRED = "Required"

type Payload = JsonObject | undefined

type Work = Pick<GateWork, "records" | "limits">

// ---- The worked-out responses ----

const isMoisture = (value: number) => value >= 0 && value < 100

function divided(one: number, by: number): number | undefined {
  return by === 0 ? undefined : one / by
}

// The water that left the feed as it dried, both moistures in percent of the wet weight.
function waterEvaporated(
  feed: number,
  before: number,
  after: number
): number | undefined {
  return isMoisture(before) && isMoisture(after) && after < before
    ? (feed * (before - after)) / (100 - after)
    : undefined
}

// The result of a response from the numbers of its inputs, in their order, or undefined
// while one is missing or it cannot be worked out.
export function responseOf(
  kind: string,
  inputs: readonly (number | undefined)[]
): number | undefined {
  const known = inputs.filter((value) => value !== undefined)

  if (known.length < inputs.length) {
    return undefined
  }

  const [first = 0, second = 0, third = 0, fourth = 0] = known

  switch (kind) {
    case KINDS.ratio:
      return divided(first, second)
    case KINDS.water:
      return waterEvaporated(first, second, third)
    case KINDS.energy: {
      const water = waterEvaporated(first, second, third)

      return water === undefined ? undefined : divided(fourth, water)
    }

    default:
      return undefined
  }
}

// ---- The runs ----

export type LoggedRun = {
  id: string
  // Its row of the log, with only its ID while nobody has written in it.
  row: JsonObject
  // "" until one is picked.
  status: string
  // By the ID of the factor, the measure or the worked-out response, what there is. A
  // worked-out one is not rounded, so that a mean of them is exact: round it (`rounded`)
  // before it is compared.
  values: ReadonlyMap<string, number>
  // What is wrong in its cells of the log, and which numbers of its grids are missing.
  wrong: { column: string; message: string }[]
  missing: { field: string; item: string }[]
  isComplete: boolean
}

// The log as an answer counts in it: every typed cell is asked for, and an instrument is
// one of the register. Which cells a run does without is up to its status.
const askedLog = (register: Register) => ({
  ...log,
  columns: log.columns.map((column) =>
    column.systemFilled
      ? column
      : column.type === "select" && column.optionsFrom
        ? {
            ...column,
            optionsFrom: undefined,
            options: [...register.keys()],
            required: true,
          }
        : { ...column, required: true }
  ),
})

const WHY = "why"

const isEmpty = (row: JsonObject, column: string) =>
  String(row[column] ?? "").trim() === ""

function wrongCount(row: JsonObject): string | undefined {
  const done = numberOf(row, "replicates")

  return done !== undefined && (!Number.isInteger(done) || done < 1)
    ? "Enter a whole number of 1 or more."
    : undefined
}

// Why a run cannot be Valid: too few replicates, or a fixed control outside its range.
function whyNotValid(
  row: JsonObject,
  values: ReadonlyMap<string, number>,
  { records, limits }: Work
): string | undefined {
  const done = numberOf(row, "replicates")
  const least = limits.min_replicates ?? 1

  if (done !== undefined && !wrongCount(row) && done < least) {
    return `A valid run needs at least ${least} ${least === 1 ? "replicate" : "replicates"}.`
  }

  for (const measure of tableOf(records[DOE_PLAN], measures.field.key)) {
    const value = values.get(textOf(measure, "id"))
    const lowest = numberOf(measure, "lowest")
    const highest = numberOf(measure, "highest")

    if (
      textOf(measure, "role") === FIXED_CONTROL &&
      value !== undefined &&
      lowest !== undefined &&
      highest !== undefined &&
      (value < lowest || value > highest)
    ) {
      return `${textOf(measure, "name")} is ${value}. A valid run needs ${lowest} to ${highest}.`
    }
  }

  return undefined
}

function wrongIn(
  row: JsonObject,
  values: ReadonlyMap<string, number>,
  register: Register,
  work: Work
): LoggedRun["wrong"] {
  const status = textOf(row, "status")
  const count = wrongCount(row)
  const late = status === VALID ? uncalibratedOn(row, "date", register) : []
  const notValid = status === VALID ? whyNotValid(row, values, work) : undefined

  // An excluded run needs only its reason, and one without a status needs that first.
  const isAsked = (key: string) => {
    switch (status) {
      case EXCLUDED:
        return key === WHY
      case FLAGGED:
        return true
      case VALID:
        return key !== WHY
      default:
        return key === "status"
    }
  }

  const asked = log.columns.flatMap(({ key, systemFilled }) =>
    !systemFilled && isAsked(key) ? [key] : []
  )

  return [
    ...asked
      .filter((column) => isEmpty(row, column))
      .map((column) => ({ column, message: REQUIRED })),
    ...(count ? [{ column: "replicates", message: count }] : []),
    ...(late.length > 0
      ? [{ column: "instruments", message: notCalibrated(late) }]
      : []),
    ...(notValid ? [{ column: "status", message: notValid }] : []),
  ]
}

const idsOf = (payload: Payload, table: { field: { key: string } }) =>
  tableOf(payload, table.field.key).map((row) => textOf(row, "id"))

// Every run of the plan with what was logged for it, in the order of the plan. One nobody
// has written in yet is there too. `payload` is that of P6.3 as it is typed or saved, and
// `records` hold the plan.
export function loggedRuns(payload: Payload, work: Work): LoggedRun[] {
  const { records } = work
  const plan = records[DOE_PLAN]
  const register = instrumentsIn(payload, records[RAW_TEST_DATA])
  const followed = withFollowedRows({ fields: [log] }, payload ?? {}, records)
  const finished = finishedRows(askedLog(register), followed)

  const grids = [
    { field: REACHED, items: idsOf(plan, factors) },
    { field: MEASURED, items: idsOf(plan, measures) },
  ].map(({ field, items }) => ({
    field,
    items,
    cells: itemGridOf(payload?.[field]).cells,
  }))

  const responses = tableOf(plan, derived.field.key)

  return tableOf(followed, log.key).map((row, index): LoggedRun => {
    const id = textOf(row, "id")
    const status = textOf(row, "status")

    const typed = grids.flatMap(({ field, items, cells }) =>
      items.map((item) => ({
        field,
        item,
        value: gridNumber(cells[item]?.[id]?.[LEVEL]),
      }))
    )

    const values = new Map(
      typed.flatMap(({ item, value }) =>
        value === undefined ? [] : [[item, rounded(value)] as const]
      )
    )

    const results = responses.map((response) => {
      const inputs = inputsOf(response).map((key) =>
        values.get(textOf(response, key))
      )

      return {
        response,
        // What is still missing is said where it is, on this screen or in the plan.
        hasInputs: inputs.length > 0 && !inputs.includes(undefined),
        result: responseOf(textOf(response, "kind"), inputs),
      }
    })

    const workedOut = results.flatMap(({ response, result }) =>
      result === undefined ? [] : [[textOf(response, "id"), result] as const]
    )

    const isCounted = status === VALID || status === FLAGGED

    const missing = isCounted
      ? typed.flatMap(({ field, item, value }) =>
          value === undefined ? [{ field, item }] : []
        )
      : []

    const inCells = wrongIn(row, values, register, work)

    const impossible =
      isCounted &&
      missing.length === 0 &&
      !inCells.some(({ column }) => column === "status")
        ? results.find(
            ({ hasInputs, result }) => hasInputs && result === undefined
          )
        : undefined

    const wrong = impossible
      ? [
          ...inCells,
          {
            column: "status",
            message: `${textOf(impossible.response, "name")} cannot be worked out from these numbers.`,
          },
        ]
      : inCells

    return {
      id,
      row,
      status,
      values: new Map([...values, ...workedOut]),
      wrong,
      missing,
      isComplete:
        status === EXCLUDED
          ? !isEmpty(row, WHY)
          : status !== "" &&
            finished[index]! &&
            wrong.length === 0 &&
            missing.length === 0 &&
            workedOut.length === responses.length,
    }
  })
}

export const runsWith = (runs: readonly LoggedRun[], status: string) =>
  runs.filter((run) => run.status === status)

// "10 of 10"
export const validText = (runs: readonly LoggedRun[]) =>
  `${runsWith(runs, VALID).length} of ${runs.length}`

// The mean and the highest of one factor, measure or response over the valid runs that have
// it. An excluded or flagged run is in neither.
export function averageOf(
  runs: readonly LoggedRun[],
  item: string
): { average: number; highest: number } | undefined {
  const found = runsWith(runs, VALID).flatMap(
    ({ values }) => values.get(item) ?? []
  )

  return found.length === 0
    ? undefined
    : {
        average: rounded(
          found.reduce((sum, value) => sum + value, 0) / found.length
        ),
        highest: rounded(Math.max(...found)),
      }
}

const shown = (value: number | undefined) =>
  value === undefined ? NOTHING : resultText(value)

// The last lines of a grid.
function footOf(runs: readonly LoggedRun[], items: readonly string[]) {
  const line = (key: "average" | "highest") => ({
    items: Object.fromEntries(
      items.map((item) => [
        item,
        { [LEVEL]: shown(averageOf(runs, item)?.[key]) },
      ])
    ),
  })

  return { average: line("average"), highest: line("highest") }
}

export function rawDataValues(payload: JsonObject, work: GateWork): JsonObject {
  const plan = work.records[DOE_PLAN]
  const { isCleared, missing } = testingClearance(work)
  const runs = loggedRuns(payload, work)

  const planned = new Map(plannedRuns(plan).map((run) => [run.id, run]))
  const responses = idsOf(plan, derived)

  return {
    testing: isCleared ? TESTING_CLEARED : `${TESTING_ON_HOLD}. ${missing}`,
    [TESTING_LOCK]: isCleared ? "" : NOT_CLEARED,
    [log.key]: tableOf(payload, log.key).map((row) => {
      const run = planned.get(textOf(row, "id"))

      return {
        ...row,
        type: run ? runType(run) : NOTHING,
        planned: String(run?.replicates ?? NOTHING),
      }
    }),
    validRuns: validText(runs),
    flaggedRuns: String(runsWith(runs, FLAGGED).length),
    excludedRuns: String(runsWith(runs, EXCLUDED).length),
    [workedKeyOf({ key: REACHED })]: {
      cells: {},
      foot: footOf(runs, idsOf(plan, factors)),
    },
    [workedKeyOf({ key: MEASURED })]: {
      cells: {},
      foot: footOf(runs, idsOf(plan, measures)),
    },
    [workedKeyOf({ key: DERIVED })]: {
      cells: Object.fromEntries(
        responses.map((item) => [
          item,
          Object.fromEntries(
            runs.map(({ id, values }) => [
              id,
              { [LEVEL]: shown(values.get(item)) },
            ])
          ),
        ])
      ),
      foot: footOf(runs, responses),
    },
  }
}

// The rows of the log and of the grids are the runs of the plan, in its order.
export const rawDataProblems = (
  payload: JsonObject,
  work: Work
): FieldError[] =>
  loggedRuns(payload, work).flatMap(({ wrong, missing }, row) => [
    ...wrong.map((each) => ({ field: log.key, row, ...each })),
    ...missing.map(({ field, item }) => ({
      field,
      row,
      column: gridCellKey(item, LEVEL),
      message: REQUIRED,
    })),
  ])
