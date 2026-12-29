import type { JsonObject } from "@imhogen/engine/db/schema"
import { ownRowOptions } from "@imhogen/engine/fields/own-rows"
import type { Column, TableField } from "@imhogen/engine/tools/define-tool"
import { z } from "zod"

import { studentRoles } from "@/db/schema/lists"
import { finishedRows } from "@/lib/finished-rows"
import { tableOf, type GateCheck, type GateWork } from "@/lib/gate"
import { namedProblem } from "@/lib/named-problem"
import type { LimitKey, LimitsNow } from "@/lib/project-limits"
import { phaseTitle, routes } from "@/lib/project-routes"
import { roleTitle } from "@/lib/role-names"

// Tables whose rows must each be settled, as data: their columns, their least number of
// rows, and what makes a row finished and settled. The page counts the rows as they are
// typed and the checks count the saved ones, both with the functions here, so nothing
// here needs the server. A workbook keeps its own tables in its folder.

const written = z.string().catch("")

type Records = GateWork["records"]

// The answers of a list that are good or bad, which show and print in their colour.
type Tones = Record<string, "good" | "bad">

export const YES = "Yes"

export const NO = "No"

export const OPEN = "Open"

export const text = (key: string, label: string): Column => ({
  key,
  label,
  type: "text",
  required: true,
})

export const longText = (key: string, label: string): Column => ({
  key,
  label,
  type: "longText",
  required: true,
})

export const list = (
  key: string,
  label: string,
  options: string[],
  startsAs?: string,
  tones?: Tones
): Column => ({
  key,
  label,
  type: "select",
  options,
  required: true,
  ...(startsAs !== undefined && { startsAs }),
  ...(tones && { tones }),
})

export const keptId = (
  label: string,
  prefix: string,
  keptIn: string
): Column => ({
  key: "id",
  label,
  type: "text",
  numbered: { prefix, digits: 2, keptIn },
})

// One or more student roles of the project, each named in full in the list.
export const rolePick = (key: string, label: string): Column => ({
  key,
  label,
  type: "select",
  multiple: true,
  options: [...studentRoles],
  optionNames: Object.fromEntries(
    studentRoles.map((role) => [role, roleTitle(role)])
  ),
  required: true,
})

// One or more later phases of the research route, from `from` to P7, each named in
// full in the list.
export function laterPhase(
  key: string,
  label: string,
  { from = 2, multiple = true }: { from?: number; multiple?: boolean } = {}
): Column {
  const phases = routes["AC-RD"].phases.filter(
    ({ number }) => number >= from && number <= 7
  )

  return {
    key,
    label,
    type: "select",
    ...(multiple && { multiple: true }),
    options: phases.map(({ number }) => `P${number}`),
    optionNames: Object.fromEntries(
      phases.map((phase) => [`P${phase.number}`, phaseTitle(phase)])
    ),
    required: true,
  }
}

// A cell the app fills in on each row (lib/live-values.ts).
export const workedOut = (key: string, label: string) => ({
  key,
  label,
  type: "text" as const,
  systemFilled: true,
  wraps: true as const,
})

// What the app says of a row, with each answer it can have and whether that is good or
// bad, null for neither.
export const resultOf = (
  key: string,
  label: string,
  answers: Readonly<Record<string, "good" | "bad" | null>>
) => ({
  key,
  label,
  type: "select" as const,
  options: Object.keys(answers),
  systemFilled: true,
  wraps: true as const,
  tones: Object.fromEntries(
    Object.entries(answers).flatMap(([answer, tone]) =>
      tone ? [[answer, tone] as const] : []
    )
  ),
})

// A table whose rows people add, and what makes a finished row of it settled.
export type RegisterTable = {
  // The fewest rows it may have, and the empty rows it opens on. With `limit`, this
  // is what the limit starts on, and the project's own number counts.
  least: number
  limit?: LimitKey
  // "Only 2 of 3 problems are complete."
  plural: string
  // The same as a check says it, "4 of 4 questions". Left out, it is `plural`.
  foundAs?: string
  settledWhen: Readonly<Record<string, string>>
  // For each row, whether it leads back to what it must, such as a problem of P1.1. A
  // row that does not is never settled.
  traced?: (payload: JsonObject | undefined, records: Records) => boolean[]
  // What is wrong between the answers of a row, or with the rest of the screen, by its
  // column. Such a row is not finished.
  wrongIn?: (
    row: JsonObject,
    payload: JsonObject | undefined
  ) => { column: string; message: string } | undefined
  // The same for what depends on the other rows of the table. They are read once, for all
  // rows, so that a long table never searches itself for each of them.
  wrongAmong?: (
    payload: JsonObject | undefined
  ) => (row: JsonObject) => { column: string; message: string } | undefined
  // The screens of an earlier phase its lists pick from. A check never sees their
  // records, so any pick from them is an answer here; the engine refuses one whose row
  // is gone.
  earlierScreens?: readonly string[]
  // The count under the table.
  count: { key: string; label: string }
  field: TableField
}

export const register = ({
  key,
  label,
  columns,
  ...rest
}: Omit<RegisterTable, "field"> & {
  key: string
  label: string
  columns: Column[]
}): RegisterTable => ({
  ...rest,
  field: {
    key,
    label,
    type: "table",
    required: true,
    startsWithRow: rest.least,
    // One that is a limit is set as the screen is read (lib/limited-rows.ts).
    ...(!rest.limit && { leastRows: rest.least }),
    confirmRemove: true,
    columns,
  },
})

// A table as its screen has it: the table, the highest number it gave, so
// none is given twice, and the count of its settled rows under it.
export const registerFields = (
  { field, count }: RegisterTable,
  lastNumber: string,
  section = "Totals"
) => [
  field,
  {
    key: lastNumber,
    label: "Last number given",
    type: "number" as const,
    systemFilled: true,
    hidden: true,
  },
  {
    ...count,
    type: "text" as const,
    systemFilled: true,
    section,
  },
]

// A row described as "N/A" is not offered, as in the list itself (describedRows in
// packages/engine/src/records/options-from.ts).
const isOffered = (option: string) => !/: n\/a$/i.test(option)

// The table with the rows of the other screens its lists pick from, as `records`
// holds those screens, so a pick of a row that is gone counts as no answer. A list that
// picks from an earlier screen is answered by any pick, as a text is.
const withPickedScreens = (
  table: TableField,
  records: Records,
  earlier: readonly string[] = []
): TableField => ({
  ...table,
  columns: table.columns.map((column) => {
    if (column.type !== "select" || !Array.isArray(column.optionsFrom)) {
      return column
    }

    if (column.optionsFrom.some(({ tool }) => earlier.includes(tool ?? ""))) {
      const { key, label, required } = column

      return { key, label, required, type: "text" }
    }

    const options = column.optionsFrom.flatMap(({ tool, ...source }) =>
      tool === undefined
        ? []
        : ownRowOptions([source], records[tool] ?? {}).filter(isOffered)
    )

    return { ...column, options: [...column.options, ...options] }
  }),
})

export type RowState = { id: string; isFinished: boolean; isSettled: boolean }

// `records` holds the other screens of the phase, for a table that picks their rows
// or traces to them.
export function rowStates(
  {
    field,
    settledWhen,
    traced,
    wrongIn,
    wrongAmong,
    earlierScreens,
  }: Omit<RegisterTable, "count">,
  payload: JsonObject | undefined,
  records: Records = {}
): RowState[] {
  const finished = finishedRows(
    withPickedScreens(field, records, earlierScreens),
    payload
  )

  const traces = traced?.(payload, records)
  const wrongBeside = wrongAmong?.(payload)

  return tableOf(payload, field.key).map((row, index) => {
    const isFinished =
      finished[index]! && !wrongIn?.(row, payload) && !wrongBeside?.(row)

    return {
      id: written.parse(row.id),
      isFinished,
      isSettled:
        isFinished &&
        (traces?.[index] ?? true) &&
        Object.entries(settledWhen).every(
          ([column, answer]) => row[column] === answer
        ),
    }
  })
}

// "4 of 5": the settled rows of all rows.
export function settledCount(
  table: RegisterTable,
  payload: JsonObject | undefined,
  records?: Records
): string {
  const states = rowStates(table, payload, records)

  return `${states.filter(({ isSettled }) => isSettled).length} of ${states.length}`
}

// The counts under the tables of a screen.
export const totalsOf =
  (...tables: RegisterTable[]) =>
  (payload: JsonObject, records?: Records): JsonObject =>
    Object.fromEntries(
      tables.map((table) => [
        table.count.key,
        settledCount(table, payload, records),
      ])
    )

// The fewest rows a table may have, with the project's limits as given.
export const leastOf = (
  { least, limit }: Pick<RegisterTable, "least" | "limit">,
  limits: LimitsNow
): number => (limit ? limits[limit] : null) ?? least

// Passes when every table has its least number of finished rows and every row is
// settled. A row with an ID and nothing else is neither. The sheet counts any row
// with a first cell typed.
export function settledCheck({
  tables,
  ...check
}: Pick<GateCheck, "id" | "check" | "screen" | "alsoScreens"> & {
  tables: readonly RegisterTable[]
}): GateCheck {
  const { screen } = check

  const needed = (limits: LimitsNow) =>
    tables
      .map((table) => `${leastOf(table, limits)} ${table.plural}`)
      .join(", ")

  return {
    ...check,
    limits: tables.flatMap(({ limit }) => (limit ? [limit] : [])),
    needed: (limits) => `At least ${needed(limits)}`,
    run: ({ records, limits }) => {
      const payload = records[screen]

      const [short] = tables.flatMap((table) => {
        const least = leastOf(table, limits)

        const finished = rowStates(table, payload, records).filter(
          ({ isFinished }) => isFinished
        ).length

        return finished < least
          ? [`Only ${finished} of ${least} ${table.plural} are complete.`]
          : []
      })

      const open = tables.flatMap((table) =>
        rowStates(table, payload, records).flatMap(({ id, isSettled }) =>
          isSettled ? [] : [id]
        )
      )

      return {
        found: tables
          .map(
            (table) =>
              `${settledCount(table, payload, records)} ${table.foundAs ?? table.plural}`
          )
          .join(", "),
        ...(short ? { problem: short } : namedProblem("Not settled yet", open)),
      }
    },
  }
}
