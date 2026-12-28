import type { JsonObject } from "@imhogen/engine/db/schema"
import type { Column, TableField } from "@imhogen/engine/tools/define-tool"
import { z } from "zod"

import { tableOf } from "@/lib/gate"
import { rounded } from "@/lib/project-limits"
import { AT_LEAST, AT_MOST, BETWEEN } from "@/lib/spec-lists"
import { RESEARCH_AIMS, SUBSYSTEMS_AND_TRL } from "@/lib/tool-id"

import {
  keptId,
  list,
  longText,
  text,
  workedOut,
  type RegisterTable,
} from "../settled-tables"

// The five tables of P6.1 as data, and what is wrong in one of their rows. What they add
// up to is in doe-values.ts. The screens after this one read the keys named here.

export const RESPONSE = "Response (DV)"

export const FIXED_CONTROL = "Fixed Control"

export const OTHER_READING = "Other Reading"

// What the app works out from the readings of a run.
export const KINDS = {
  ratio: "Ratio",
  water: "Water evaporated",
  energy: "Energy per kg of water",
} as const

export const RUNS_JUDGED = {
  all: "All runs",
  center: "Center points",
  low: "Low level",
  high: "High level",
} as const

export const JUDGED_ON = {
  every: "Every run",
  mean: "Mean of the runs",
  difference: "Difference between runs",
  deviation: "Standard deviation",
} as const

export const IF_REFUTED = {
  disproves: "Disproves the idea",
  changes: "Changes the design",
} as const

export const MORE_THAN_FIRST = "This must be more than the first number."

type Wrong = { column: string; message: string }

const numberIn = z.number().optional().catch(undefined)

const written = z.string().catch("")

// A typed number without what decimals leave behind, or undefined for none.
export const numberOf = (row: JsonObject, column: string) => {
  const value = numberIn.parse(row[column])

  return value === undefined ? undefined : rounded(value)
}

export const textOf = (row: JsonObject, column: string) =>
  written.parse(row[column]).trim()

export type Levels = { low: number; center: number; high: number }

// The three levels of a factor once all are typed.
export function levelsOf(factor: JsonObject): Levels | undefined {
  const low = numberOf(factor, "low")
  const center = numberOf(factor, "center")
  const high = numberOf(factor, "high")

  return low === undefined || center === undefined || high === undefined
    ? undefined
    : { low, center, high }
}

export function wrongInFactor(factor: JsonObject): Wrong[] {
  const levels = levelsOf(factor)

  return levels && !(levels.low < levels.center && levels.center < levels.high)
    ? [{ column: "center", message: "Center must lie between Low and High." }]
    : []
}

export function wrongInMeasure(row: JsonObject): Wrong[] {
  const lowest = numberOf(row, "lowest")
  const highest = numberOf(row, "highest")

  return textOf(row, "role") === FIXED_CONTROL &&
    lowest !== undefined &&
    highest !== undefined &&
    lowest > highest
    ? [{ column: "highest", message: MORE_THAN_FIRST }]
    : []
}

export const INPUTS = ["first", "second", "third", "fourth"] as const

// The inputs a kind takes, by the key of their cell, and what each is.
const inputNames = {
  [KINDS.ratio]: ["Divide", "By"],
  [KINDS.water]: [
    "Wet feed rate (kg/hr)",
    "Moisture before (% WB)",
    "Moisture after (% WB)",
  ],
  [KINDS.energy]: [
    "Wet feed rate (kg/hr)",
    "Moisture before (% WB)",
    "Moisture after (% WB)",
    "Heat input (MJ/hr)",
  ],
} as const

const inputsByKind = new Map<string, readonly string[]>(
  Object.entries(inputNames)
)

// The keys of the inputs a worked-out response uses, in their order.
export const inputsOf = (row: JsonObject) =>
  INPUTS.slice(0, inputsByKind.get(textOf(row, "kind"))?.length ?? 0)

export function wrongInDerived(row: JsonObject): Wrong[] {
  const picks = inputsOf(row).map((column) => ({
    column,
    pick: textOf(row, column),
  }))

  return picks.flatMap(({ column, pick }, index) =>
    pick !== "" && picks.slice(0, index).some((each) => each.pick === pick)
      ? [{ column, message: "Pick two different quantities." }]
      : []
  )
}

export function wrongInHypothesis(row: JsonObject): Wrong[] {
  const target = numberOf(row, "target")
  const upTo = numberOf(row, "upTo")

  return textOf(row, "comparison") === BETWEEN &&
    target !== undefined &&
    upTo !== undefined &&
    upTo <= target
    ? [{ column: "upTo", message: MORE_THAN_FIRST }]
    : []
}

const replicates = z.number().int().min(1)

export const wrongInRun = (row: JsonObject): Wrong[] =>
  numberIn.parse(row.replicates) !== undefined &&
  !replicates.safeParse(row.replicates).success
    ? [
        {
          column: "replicates",
          message: "Enter a whole number of 1 or more.",
        },
      ]
    : []

// One of the tables, with no count of its own under it.
export type PlanTable = Omit<RegisterTable, "count">

const table = ({
  key,
  label,
  called,
  columns,
  look,
  ...rest
}: Omit<PlanTable, "field" | "settledWhen"> & {
  key: string
  label: string
  // What a message calls a row, "Factor FAC-02".
  called: string
  columns: Column[]
  look?: Partial<TableField>
}): PlanTable => ({
  ...rest,
  settledWhen: {},
  field: {
    key,
    label,
    type: "table",
    required: rest.least > 0,
    ...(rest.least > 0 && { startsWithRow: rest.least }),
    // One that is a limit is set as the screen is read (lib/limited-rows.ts).
    ...(rest.least > 0 && !rest.limit && { leastRows: rest.least }),
    confirmRemove: true,
    rowName: { column: "id", fallback: called },
    columns,
    ...look,
  },
})

// Two rows of one table never have the same name. The engine says so under the cell.
const sharesName =
  (key: string) =>
  (row: JsonObject, payload: JsonObject | undefined): Wrong | undefined => {
    const name = textOf(row, "name").toLowerCase()

    const same = tableOf(payload, key).filter(
      (each) => textOf(each, "name").toLowerCase() === name
    )

    return name !== "" && same.length > 1
      ? { column: "name", message: "The same name twice." }
      : undefined
  }

const uniqueName = (label: string): Column => ({
  key: "name",
  label,
  type: "text",
  required: true,
  unique: true,
})

const number = (key: string, label: string): Column => ({
  key,
  label,
  type: "number",
  required: true,
})

const basis = text("basis", "Control / Measurement Basis")

export const factors = table({
  key: "factors",
  label: "Factors & levels",
  called: "Factor",
  least: 3,
  plural: "factors",
  wrongIn: (row, payload) =>
    wrongInFactor(row)[0] ?? sharesName("factors")(row, payload),
  columns: [
    keptId("Factor ID", "FAC-", "lastFactor"),
    uniqueName("Parameter Name"),
    number("low", "Low (-1)"),
    number("center", "Center (0)"),
    number("high", "High (+1)"),
    text("unit", "Unit"),
    basis,
  ],
})

const onlyFixed = { column: "role", is: [FIXED_CONTROL] }

export const measures = table({
  key: "measures",
  label: "Responses & fixed controls",
  called: "Variable",
  least: 3,
  plural: "responses and controls",
  wrongIn: (row, payload) =>
    wrongInMeasure(row)[0] ?? sharesName("measures")(row, payload),
  columns: [
    keptId("Var ID", "VAR-", "lastMeasure"),
    list("role", "Variable Role", [RESPONSE, FIXED_CONTROL, OTHER_READING]),
    uniqueName("Parameter Name"),
    text("unit", "Unit"),
    {
      key: "lowest",
      label: "Lowest Allowed",
      type: "number",
      usedWhen: onlyFixed,
    },
    {
      key: "highest",
      label: "Highest Allowed",
      type: "number",
      usedWhen: onlyFixed,
    },
    basis,
  ],
})

const fromFactors = {
  field: factors.field.key,
  column: "id",
  describedBy: "name",
}

const fromMeasures = {
  field: measures.field.key,
  column: "id",
  describedBy: "name",
}

const kinds = Object.values(KINDS)

const input = (key: (typeof INPUTS)[number], index: number): Column => {
  const usedBy = kinds.filter((kind) => inputsByKind.get(kind)![index])

  return {
    key,
    label: `Input ${index + 1}`,
    type: "select",
    options: [],
    optionsFrom: [fromFactors, fromMeasures],
    storesId: true,
    usedWhen: { column: "kind", is: usedBy },
    labelWhen: [
      {
        column: "kind",
        is: Object.fromEntries(
          usedBy.map((kind) => [kind, inputsByKind.get(kind)![index]!])
        ),
      },
    ],
  }
}

export const derived = table({
  key: "derived",
  label: "Worked-out responses",
  called: "Response",
  least: 0,
  plural: "worked-out responses",
  wrongIn: (row, payload) =>
    wrongInDerived(row)[0] ?? sharesName("derived")(row, payload),
  look: { layout: "cards" },
  columns: [
    keptId("Calc ID", "CAL-", "lastDerived"),
    uniqueName("Name"),
    text("unit", "Unit"),
    list("kind", "Kind", kinds),
    ...INPUTS.map(input),
  ],
})

export const hypotheses = table({
  key: "hypotheses",
  label: "Experimental hypotheses",
  called: "Hypothesis",
  least: 4,
  plural: "hypotheses",
  earlierScreens: [RESEARCH_AIMS, SUBSYSTEMS_AND_TRL],
  wrongIn: (row) => wrongInHypothesis(row)[0],
  look: { layout: "cards" },
  columns: [
    keptId("Exp ID", "EXP-", "lastHypothesis"),
    {
      key: "upstream",
      label: "Upstream Link",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: [
        {
          tool: RESEARCH_AIMS,
          field: "questions",
          column: "id",
          describedBy: "question",
        },
        {
          tool: SUBSYSTEMS_AND_TRL,
          field: "gaps",
          column: "id",
          describedBy: "uncertainty",
        },
      ],
      required: true,
    },
    longText("statement", "Testable Experimental Hypothesis"),
    {
      key: "factor",
      label: "Primary IV",
      type: "select",
      options: [],
      optionsFrom: [fromFactors],
      storesId: true,
      required: true,
    },
    {
      key: "response",
      label: "Primary DV",
      type: "select",
      options: [],
      optionsFrom: [
        { ...fromMeasures, onlyWhere: { column: "role", is: RESPONSE } },
        { field: derived.field.key, column: "id", describedBy: "name" },
      ],
      storesId: true,
      required: true,
    },
    list("runs", "Runs Judged", Object.values(RUNS_JUDGED)),
    {
      key: "levelOf",
      label: "Level of Factor",
      type: "select",
      options: [],
      optionsFrom: [fromFactors],
      storesId: true,
      usedWhen: { column: "runs", is: [RUNS_JUDGED.low, RUNS_JUDGED.high] },
    },
    list("judgedOn", "Judged On", Object.values(JUDGED_ON)),
    list("comparison", "Comparison", [AT_LEAST, AT_MOST, BETWEEN]),
    number("target", "Target"),
    {
      key: "upTo",
      label: "Up To",
      type: "number",
      usedWhen: { column: "comparison", is: [BETWEEN] },
    },
    text("method", "Method"),
    list("ifRefuted", "If Refuted", Object.values(IF_REFUTED)),
  ],
})

export const runs = table({
  key: "runs",
  label: "DOE run plan",
  called: "Run",
  least: 8,
  limit: "min_doe_runs",
  plural: "runs",
  wrongIn: (row) => wrongInRun(row)[0],
  columns: [
    keptId("Run ID", "RUN-", "lastRun"),
    { ...workedOut("stdOrder", "Std Order"), isShort: true },
    workedOut("type", "Run Type"),
    number("replicates", "Replicates"),
  ],
})

// The grid of the levels of every run, right under them, and the one number in its cells.
export const LEVELS = "levels"

export const LEVEL = "value"
