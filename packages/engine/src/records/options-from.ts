import { and, desc, eq, ne, sql } from "drizzle-orm"
import { z } from "zod"

import { drawingValue } from "../fields/drawing-value"
import { toolRecords, type JsonObject } from "../db/schema"
import type { Transaction } from "../db"
import type {
  ConceptGridOption,
  ConceptGridRowOptions,
} from "../fields/concept-grid"
import { rowNumber } from "../fields/fixed-rows"
import { isKept } from "../fields/kept-ids"
import { groupTitle, scoreGridOf } from "../fields/score-grid"
import { isUsed } from "../fields/used-cells"
import {
  describedOption,
  idOfOption,
  picksOf,
  pickPreviewKey,
} from "../fields/multi-pick"
import { isListed, NOT_AN_OPTION, ownRowOptions } from "../fields/own-rows"
import { unmetItemGrids } from "./item-grids"
import { isPickable, pickedFrom } from "./project-reads"
import type {
  DescribedSource,
  Field,
  PreviewSource,
} from "../tools/define-tool"
import { tools } from "../tools/registry"

import type { FieldError } from "./validate"

type Reader = Pick<Transaction, "select">

type OptionsFromSelect = Extract<Field, { type: "select" }> & {
  optionsFrom: NonNullable<Extract<Field, { type: "select" }>["optionsFrom"]>
}

type TableSource = Extract<OptionsFromSelect["optionsFrom"], { column: string }>

type GroupSource = Extract<OptionsFromSelect["optionsFrom"], { groups: true }>

// A select's options as the project has them now: every row of the source
// table, and those that cannot be picked, since another record already holds
// them or they were taken before. Or every group of the source score grid,
// picked by its whole title (`exact`), with the one decided on there as the
// `start`.
export type LiveOptions = {
  options: string[]
  taken: string[]
  start?: string
  exact?: boolean
}

const rows = z.array(z.record(z.string(), z.unknown()).catch({})).catch([])

const text = z.string().catch("")

// The selects of the tool whose options come from another tool's record.
function selectsFromOtherTools(toolId: string): OptionsFromSelect[] {
  return (tools.getTool(toolId)?.fields ?? []).flatMap((field) =>
    field.type === "select" && field.optionsFrom
      ? // SAFETY: the check just made holds that optionsFrom is set.
        [field as OptionsFromSelect]
      : []
  )
}

// The selects of the tool whose options come from another tool's table.
export function selectsFromTables(toolId: string): OptionsFromSelect[] {
  return selectsFromOtherTools(toolId).filter(
    (field) => "column" in field.optionsFrom
  )
}

// The SN an option starts with, such as "2.2" of "2.2 Fabrication
// Milestone", so a row keeps its place when its description is changed.
export function snOf(option: string): string {
  return option.trim().split(/\s+/)[0] ?? ""
}

// Each row of the source table, as "SN Description": the SN from the
// table's numbered column, such as 2.1, 2.2, and the description from
// `column`.
async function rowOptions(
  database: Reader,
  projectId: string,
  from: TableSource,
  read?: SourceReader
): Promise<string[]> {
  const table = tools
    .getTool(from.tool)
    ?.fields.find((field) => field.key === from.field)

  const numbered =
    table?.type === "table"
      ? table.columns.find((column) => column.numbered)
      : undefined

  const payload = read
    ? await read(from.tool)
    : await pickedFrom(database, projectId, from.tool)

  return rows.parse(payload[from.field]).map((row, index) => {
    const sn = numbered
      ? (rowNumber(numbered, index, row) ?? "")
      : String(index + 1)

    const named = text.parse(row[from.column]).trim()

    return named === "" ? sn : `${sn} ${named}`
  })
}

// Each group of the project's locked score grid, by its title, such as
// "Synthesis 1 · Concept A", starting on the one decided on there.
async function groupOptions(
  database: Reader,
  projectId: string,
  from: GroupSource,
  read?: SourceReader
): Promise<LiveOptions> {
  const grid = tools
    .getTool(from.tool)
    ?.fields.find((field) => field.key === from.field)

  if (grid?.type !== "scoreGrid") {
    return { options: [], taken: [], exact: true }
  }

  const payload = read
    ? await read(from.tool)
    : await pickedFrom(database, projectId, from.tool)

  const value = scoreGridOf(payload[from.field])

  const options = value.groups.map((_, index) => groupTitle(grid, value, index))

  const decided = value.groups.findIndex(
    (group) => group.decision === grid.summary.decision.exactlyOne
  )

  return { options, taken: [], start: options[decided], exact: true }
}

// What each such select of the tool offers on the project, read live, with
// the options the tool's other records (not `recordId`, nor a void one)
// already hold marked taken, by SN.
export async function liveOptionsOf(
  database: Reader,
  projectId: string,
  toolId: string,
  recordId: string | null,
  read?: SourceReader
): Promise<Map<string, LiveOptions>> {
  const selects = selectsFromOtherTools(toolId)
  const result = new Map<string, LiveOptions>()

  if (selects.length === 0) {
    return result
  }

  const others = read
    ? []
    : await database
        .select({ id: toolRecords.id, payload: toolRecords.payload })
        .from(toolRecords)
        .where(
          and(
            eq(toolRecords.projectId, projectId),
            eq(toolRecords.toolId, toolId),
            ne(toolRecords.state, "void")
          )
        )

  for (const field of selects) {
    const from = field.optionsFrom

    if ("groups" in from) {
      result.set(field.key, await groupOptions(database, projectId, from, read))

      continue
    }

    const options = await rowOptions(database, projectId, from, read)

    const held = new Set(
      others
        .filter((record) => record.id !== recordId)
        .map((record) => snOf(text.parse(record.payload[field.key])))
        .filter((sn) => sn !== "")
    )

    const taken = options.filter(
      (option, index) =>
        index < (from.takenBefore ?? 0) || held.has(snOf(option))
    )

    result.set(field.key, { options, taken })
  }

  return result
}

// The first option still free of each such select, for a record that has
// none yet, such as the next milestone to bill, or the option it starts on,
// such as the synthesis selected in P4.3.
export function firstFree(live: Map<string, LiveOptions>): JsonObject {
  return Object.fromEntries(
    [...live].flatMap(([key, { options, taken, start }]) => {
      const free = start ?? options.find((option) => !taken.includes(option))

      return free ? [[key, free]] : []
    })
  )
}

type TableField = Extract<Field, { type: "table" }>

// Where a table column's options, or a table's `covers` rule, read rows from.
type RowSource = {
  tool: string
  field: string
  column: string
  matchedOn?: string
}

// The locked record of `tool` whose `key` field holds `value`, such as the
// D8.3 of one shift, by its date. Empty when there is none.
async function lockedPayloadMatching(
  database: Reader,
  projectId: string,
  tool: string,
  key: string,
  value: string
): Promise<JsonObject> {
  const [record] = await database
    .select({ payload: toolRecords.payload })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        eq(toolRecords.toolId, tool),
        isPickable(),
        sql`${toolRecords.payload}->>${key} = ${value}`
      )
    )
    .orderBy(desc(toolRecords.cycle))
    .limit(1)

  return record?.payload ?? {}
}

// Each non-empty value of `column` in the project's locked `field` of
// `tool`, in its order, once each, such as P1.2's life phases. With
// `matchedOn`, of the locked record whose field of that name holds what
// `payload`'s does, such as the same shift's D8.3, and none while `payload`
// holds nothing there.
export async function namedRows(
  database: Reader,
  projectId: string,
  from: RowSource,
  payload: JsonObject = {},
  read?: SourceReader
): Promise<string[]> {
  const key = from.matchedOn
  const value = key === undefined ? "" : text.parse(payload[key]).trim()

  if (key !== undefined && value === "") {
    return []
  }

  const source =
    key === undefined
      ? await (read
          ? read(from.tool)
          : pickedFrom(database, projectId, from.tool))
      : await lockedPayloadMatching(database, projectId, from.tool, key, value)

  const named = rows
    .parse(source[from.field])
    .map((row) => text.parse(row[from.column]).trim())
    .filter((name) => name !== "")

  return [...new Set(named)]
}

// A row of another tool's table, as the record holds it.
type SourceRow = z.output<typeof rows>[number]

// Where a list reads the answers of another tool: the project's record as it is now,
// or what an app kept of it, such as an earlier version of Academy's.
export type SourceReader = (toolId: string) => Promise<JsonObject>

type DescribedRow = { id: string; option: string; tool: string; row: SourceRow }

// Each row of several tools' tables, in their order, as an option named by
// its ID and description, such as "SR-005: The system shall…", with the tool
// it came from. The ID is the row's `column`, or its number when that column
// is numbered, such as P1.4's SR-005. A row described as nothing or "N/A"
// is left out. A source that is another table of the same record is passed by.
export async function describedRows(
  database: Reader,
  projectId: string,
  sources: DescribedSource[],
  read: SourceReader = (tool) => pickedFrom(database, projectId, tool)
): Promise<DescribedRow[]> {
  const found: DescribedRow[] = []

  for (const { tool, ...source } of sources) {
    // Another table of the same record (fields/own-rows.ts).
    if (tool === undefined) {
      continue
    }

    const table = tools
      .getTool(tool)
      ?.fields.find((field) => field.key === source.field)

    const numbered =
      table?.type === "table"
        ? table.columns.find(
            (column) => column.key === source.column && column.numbered
          )
        : undefined

    const payload = await read(tool)

    rows.parse(payload[source.field]).forEach((row, index) => {
      const written = numbered
        ? (rowNumber(numbered, index, row) ?? "")
        : text.parse(row[source.column]).trim()

      const id = written === "" ? "" : `${source.prefix ?? ""}${written}`

      const described = text.parse(row[source.describedBy]).trim()

      if (
        id !== "" &&
        described !== "" &&
        described.toUpperCase() !== "N/A" &&
        isListed(source, row)
      ) {
        const option =
          id === described ? described : describedOption(id, described)

        if (source.unique && found.some((each) => each.option === option)) {
          return
        }

        found.push({
          id,
          option,
          tool,
          row,
        })
      }
    })
  }

  return found
}

const pickedText = z.union([z.string(), z.number().transform(String)]).catch("")

// The value a `picked` start takes from a source row: its one named column
// as held when that is a number, such as a quantity, or else the named
// columns it has as text, joined with " - ", such as a part's description
// and specification.
export function pickedValue(
  row: SourceRow,
  columns: string[]
): string | number {
  const number =
    columns.length === 1 ? z.number().safeParse(row[columns[0]!]) : undefined

  if (number?.success) {
    return number.data
  }

  return columns
    .flatMap((key) => {
      const text = pickedText.parse(row[key]).trim()

      return text === "" ? [] : [text]
    })
    .join(" - ")
}

type PickedMaps = Map<string, Map<string, Record<string, string | number>>>

// For each table column of the tool that starts from the row another of its
// columns picks (`startsFrom` with `picked`), what each option gives it,
// read live, by table and then column key: such as D7.3's Quantity, 12 for
// the D7.1 part "RM-01: Mild steel tube".
export async function pickedMapsOf(
  database: Reader,
  projectId: string,
  toolId: string
): Promise<PickedMaps> {
  const result: PickedMaps = new Map()

  for (const table of tablesOf(toolId)) {
    for (const column of table.columns) {
      const started = "startsFrom" in column ? column.startsFrom : undefined

      if (
        !started ||
        started.take === "firstName" ||
        !("picked" in started.take)
      ) {
        continue
      }

      const take = started.take

      const source = table.columns.find((each) => each.key === started.column)

      let map: Record<string, string | number> = {}

      if (source?.type === "select" && Array.isArray(source.optionsFrom)) {
        const found = await describedRows(
          database,
          projectId,
          source.optionsFrom
        )

        map = Object.fromEntries(
          found.flatMap((each) => {
            const value = pickedValue(each.row, take.picked)

            return value === "" ? [] : [[each.option, value] as const]
          })
        )
      } else if (
        source?.type === "text" &&
        "optionsFrom" in source &&
        source.optionsFrom &&
        !Array.isArray(source.optionsFrom)
      ) {
        const from = source.optionsFrom
        const payload = await pickedFrom(database, projectId, from.tool)

        const sourceRows = rows.parse(payload[from.field])

        map = Object.fromEntries(
          sourceRows.flatMap((row) => {
            const key = text.parse(row[from.column]).trim()
            const value = pickedValue(row, take.picked)

            return key === "" || value === "" ? [] : [[key, value] as const]
          })
        )
      } else {
        continue
      }

      const columns = result.get(table.key) ?? new Map()

      columns.set(column.key, map)
      result.set(table.key, columns)
    }
  }

  return result
}

// Whether every table a column picks from keeps its IDs. One of the same record names
// no tool.
function keepsSourceIds(
  toolId: string,
  sources: readonly DescribedSource[]
): boolean {
  return (
    sources.length > 0 &&
    sources.every((source) => {
      const table = tools
        .getTool(source.tool ?? toolId)
        ?.fields.find((field) => field.key === source.field)

      const idColumn =
        table?.type === "table"
          ? table.columns.find((column) => column.key === source.column)
          : undefined

      return idColumn !== undefined && isKept(idColumn)
    })
  )
}

function tablesOf(toolId: string): TableField[] {
  return (tools.getTool(toolId)?.fields ?? []).flatMap((field) =>
    field.type === "table" ? [field] : []
  )
}

// The options of each table column of the tool that takes them from another
// tool's table, read live, by table and then column key. `payload` is the
// record's, for a column read from the record that matches it (`matchedOn`). `read`
// reads another tool's answers in place of the database.
export async function liveColumnOptionsOf(
  database: Reader,
  projectId: string,
  toolId: string,
  payload: JsonObject = {},
  read?: SourceReader
): Promise<Map<string, Map<string, string[]>>> {
  const result = new Map<string, Map<string, string[]>>()

  for (const table of tablesOf(toolId)) {
    for (const column of table.columns) {
      if (column.type === "select" && column.optionsFrom) {
        const options = Array.isArray(column.optionsFrom)
          ? (
              await describedRows(database, projectId, column.optionsFrom, read)
            ).map((row) => row.option)
          : await namedRows(
              database,
              projectId,
              column.optionsFrom,
              payload,
              read
            )

        const columns = result.get(table.key) ?? new Map<string, string[]>()

        columns.set(column.key, options)
        result.set(table.key, columns)
      }

      // A text column with optionsFrom offers suggestions (type or pick).
      if (
        column.type === "text" &&
        "optionsFrom" in column &&
        column.optionsFrom &&
        !Array.isArray(column.optionsFrom)
      ) {
        const options = await namedRows(
          database,
          projectId,
          column.optionsFrom,
          payload,
          read
        )

        const columns = result.get(table.key) ?? new Map<string, string[]>()

        columns.set(column.key, options)
        result.set(table.key, columns)
      }
    }
  }

  return result
}

// The same without a database: every list reads from `read` alone.
export async function columnOptionsFrom(
  toolId: string,
  read: SourceReader,
  payload: JsonObject = {}
): Promise<Map<string, Map<string, string[]>>> {
  // SAFETY: every branch passes `read`, so `database` is never touched unless a
  // column asks for `matchedOn` (which is never used on given answers).
  const noDatabase = {} as Reader

  return liveColumnOptionsOf(noDatabase, "", toolId, payload, read)
}

// What stops a submit in the tool's tables: a cell picked from another
// tool's rows that is not one of them, and, for a table that `covers`
// another tool's rows, each of those rows no row picks.
async function unmetInTables(
  database: Reader,
  record: { projectId: string; toolId: string; payload: JsonObject }
): Promise<FieldError[]> {
  const live = await liveColumnOptionsOf(
    database,
    record.projectId,
    record.toolId,
    record.payload
  )

  const errors: FieldError[] = []

  for (const table of tablesOf(record.toolId)) {
    const written = rows.parse(record.payload[table.key])

    for (const [column, options] of live.get(table.key) ?? []) {
      const cell = table.columns.find((each) => each.key === column)

      // A text column with optionsFrom is "type or pick" - custom values
      // are allowed, so there is nothing to refuse.
      if (cell?.type === "text") {
        continue
      }

      const sources =
        cell?.type === "select" && Array.isArray(cell.optionsFrom)
          ? cell.optionsFrom
          : undefined

      const several = cell?.type === "select" && cell.multiple === true

      const storesId =
        cell?.type === "select" &&
        cell.storesId === true &&
        sources !== undefined &&
        keepsSourceIds(record.toolId, sources)

      // Several picks of rows named by their ID and description, or a single
      // pick with `storesId` from a table that keeps its IDs, are held by
      // their ID alone; any other single pick holds the option as listed,
      // such as P3b.2's Linked FID "9: Feed Meat".
      const allowed = new Set(
        sources && (several || storesId)
          ? [...ownRowOptions(sources, record.payload), ...options].map(
              idOfOption
            )
          : options
      )

      written.forEach((row, index) => {
        if (!isUsed(cell, row)) {
          return
        }

        const held = text.parse(row[column]).trim()
        const picks = several ? picksOf(held) : [held]

        for (const picked of picks) {
          if (picked !== "" && !allowed.has(picked)) {
            errors.push({
              field: table.key,
              row: index,
              column,
              message: `${picked} ${NOT_AN_OPTION}`,
            })
          }
        }
      })
    }

    if (table.covers) {
      const { column, allOf, message } = table.covers

      const picked = new Set(
        written.map((row) => text.parse(row[column]).trim())
      )

      const missing = (
        await namedRows(database, record.projectId, allOf, record.payload)
      ).filter((name) => !picked.has(name))

      if (missing.length > 0) {
        errors.push({
          field: table.key,
          message: `${message}: ${missing.join(", ")}`,
        })
      }
    }
  }

  return errors
}

// What stops a submit: a pick that is not one of the project's rows, or one
// another record already holds, and any table row of another tool a table
// must cover.
export async function unmetOptionsFrom(
  database: Reader,
  record: { id: string; projectId: string; toolId: string; payload: JsonObject }
): Promise<FieldError[]> {
  const live = await liveOptionsOf(
    database,
    record.projectId,
    record.toolId,
    record.id
  )

  const fields = [...live].flatMap(([key, { options, taken, exact }]) => {
    const picked = text.parse(record.payload[key])

    if (picked === "") {
      return []
    }

    const option = options.find((each) =>
      exact ? each === picked : snOf(each) === snOf(picked)
    )

    if (!option) {
      return [{ field: key, message: `${picked} is not one of the options` }]
    }

    return taken.includes(option)
      ? [{ field: key, message: `${option} has already been taken` }]
      : []
  })

  return [
    ...fields,
    ...(await unmetInTables(database, record)),
    ...(await unmetItemGrids(database, record)),
  ]
}

// The PDF preview of each option a table column reads from several tools'
// rows, by `pickPreviewKey`: the tool the row came from, such as P1.4 for
// P1.6's SR-005, so a picked ID opens it.
export async function pickPreviewSources(
  database: Reader,
  projectId: string,
  toolId: string
): Promise<[string, PreviewSource][]> {
  const sources: [string, PreviewSource][] = []

  for (const table of tablesOf(toolId)) {
    for (const column of table.columns) {
      if (column.type === "select" && Array.isArray(column.optionsFrom)) {
        for (const row of await describedRows(
          database,
          projectId,
          column.optionsFrom
        )) {
          sources.push([
            pickPreviewKey(table.key, column.key, row.id),
            { tool: row.tool },
          ])
        }
      }
    }
  }

  return sources
}

// Per-row pick options for a conceptGrid field, read from the source
// morphological matrix (locked). Each option is named "<FID><letter> <name>".
export async function conceptGridOptionsOf(
  database: Reader,
  projectId: string,
  toolId: string
): Promise<Map<string, ConceptGridRowOptions>> {
  const tool = tools.getTool(toolId)
  const result = new Map<string, ConceptGridRowOptions>()

  if (!tool) {
    return result
  }

  for (const field of tool.fields) {
    if (field.type !== "conceptGrid") {
      continue
    }

    const sourceTool = field.optionsFrom.tool

    const [record] = await database
      .select({ id: toolRecords.id, payload: toolRecords.payload })
      .from(toolRecords)
      .where(
        and(
          eq(toolRecords.projectId, projectId),
          eq(toolRecords.toolId, sourceTool),
          isPickable()
        )
      )

    const sourceRows = rows.parse(
      (record?.payload ?? {})[field.optionsFrom.field]
    )

    const perRow: ConceptGridOption[][] = sourceRows.map((row, rowIndex) => {
      const options = z
        .array(z.record(z.string(), z.unknown()))
        .catch([])
        .parse(row[field.optionsFrom.optionsKey])

      return options.map((opt, optionIndex) => {
        const name = text.parse(opt[field.optionsFrom.nameKey]).trim()
        const letter = String.fromCharCode(65 + (optionIndex % 26))
        const base = `${rowIndex + 1}${optionIndex < 26 ? letter : letterOf(optionIndex)}`
        const id = name === "" ? base : `${base} ${name}`

        const picture = drawingValue.safeParse(
          opt[field.optionsFrom.pictureKey]
        ).data

        if (picture) {
          return { id, name, picture }
        }

        return { id, name }
      })
    })

    result.set(field.key, { sourceRecordId: record?.id ?? null, rows: perRow })
  }

  return result
}

function letterOf(index: number): string {
  const letter = String.fromCharCode(65 + (index % 26))

  return index < 26
    ? letter
    : `${letterOf(Math.floor(index / 26) - 1)}${letter}`
}
