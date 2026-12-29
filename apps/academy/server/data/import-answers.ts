import type { JsonObject, JsonValue } from "@imhogen/engine/db/schema"
import { rowNumber, startingFixedRows } from "@imhogen/engine/fields/fixed-rows"
import { fileIdOf } from "@imhogen/engine/fields/file-reference"
import {
  gridSourcesOf,
  idAtPlace,
  itemGridOf,
  itemGridWorkedOf,
  itemsFollow,
  rowsFollow,
  workedKeyOf,
} from "@imhogen/engine/fields/item-grid"
import {
  isKept,
  isWaiting,
  keptColumnsOf,
} from "@imhogen/engine/fields/kept-ids"
import { movedPicks, rowPicksOf } from "@imhogen/engine/fields/own-rows"
import { fixedValues } from "@imhogen/engine/fields/shown-from"
import { isUnneededCell } from "@imhogen/engine/fields/unneeded-rows"
import { isSystemCell, isUsed } from "@imhogen/engine/fields/used-cells"
import {
  inOneLine,
  rowNamesOf,
  rowsIn,
} from "@imhogen/engine/records/error-words"
import type { FieldError } from "@imhogen/engine/records/validate"
import {
  isWritten,
  numericTypes,
  type Column,
  type Field,
  type ToolDefinition,
} from "@imhogen/engine/tools/define-tool"
import { isDeepStrictEqual } from "node:util"
import { z } from "zod"

import type { NotTaken } from "@/lib/import-data"
import { matchedRows } from "@/lib/matched-rows"
import type { DataField, ScreenData } from "@/lib/screen-data"
import { plain } from "@/server/phases/changed-fields"

import { answersIn, fieldsOf } from "./screen-fields"

// Puts the answers of a data file over those of its screen, from the screen's definition
// alone, as pure functions. What the file may say is in docs/ACADEMY_STUDIOS/_.md, "The
// data of a screen".

export const reasons = {
  noField: "This screen has no such field.",
  appFills: "The app fills this in.",
  goneRow: "This row is no longer there.",
  notUploaded: "This file was not uploaded to this project.",
  wrongFile: "This kind of file is not accepted here.",
  notUsed: "This row does not use this answer.",
  notNeeded: "This project does not need this row.",
}

export const TWICE = "This ID is in the file twice."

type Row = Record<string, JsonValue>

type Value = JsonValue | undefined

type TableField = Extract<Field, { type: "table" }>

type ItemGridField = Extract<Field, { type: "itemGrid" }>

export type Import = {
  // What a save is given, each new row under a stand-in.
  values: JsonObject
  // The same with the IDs as the file has them, to name an answer by.
  named: JsonObject
  errors: FieldError[]
  notTaken: NotTaken[]
}

// What the file names, by key at every depth: it may name any number of parts, and each
// is looked up once for every row.
type Spoken = ReadonlyMap<string, { label: string; parts: Spoken }>

const spokenOf = (fields: readonly DataField[] = []): Spoken =>
  new Map(
    fields.map(({ key, label, columns }) => [
      key,
      { label, parts: spokenOf(columns) },
    ])
  )

type Asked = {
  // As the screen shows it, with its lists and the rows its grids follow.
  tool: ToolDefinition
  // The answers on the screen now, and what the app works out beside them.
  current: { values: JsonObject; live: JsonObject }
  file: Pick<ScreenData, "fields" | "payload">
  // The type of each file uploaded to the project, by its ID.
  uploads: ReadonlyMap<string, string>
}

// Each made once, as they are asked of every cell of a file.
const someText = z.string()

const text = someText.catch("")

const object = z.record(z.string(), z.json())

const cellsIn = object.catch({})

const isEmpty = (value: Value) =>
  value === undefined ||
  value === null ||
  value === "" ||
  (Array.isArray(value) && value.length === 0)

const isSame = (one: Value, other: Value) =>
  isDeepStrictEqual(plain(one), plain(other))

const without = (cells: Record<string, Value>): Row =>
  Object.fromEntries(
    Object.entries(cells).flatMap(([key, value]) =>
      value === undefined || isEmpty(value) ? [] : [[key, value] as const]
    )
  )

// A field a person answers on its screen. The rest is the app's.
export const isAnswered = (field: Field, values: JsonObject): boolean =>
  isWritten(field) &&
  !(
    field.type === "table" &&
    (field.readOnly ||
      field.workedOut !== undefined ||
      (field.readOnlyWhen !== undefined &&
        values[field.readOnlyWhen.field] === field.readOnlyWhen.is))
  )

const isLogged = (column: Column) => "loggedBy" in column && column.loggedBy

// The rows of a table as the screen shows them: a table of fixed rows has them before
// anything is saved.
export const shownRows = (field: TableField, value: Value): JsonObject[] =>
  value === undefined && field.fixedRows
    ? startingFixedRows(field)
    : rowsIn(value)

// What a save sends of a row as it is: what people type, its ID or key, and what it fixes.
function sentRow(field: TableField, row: JsonObject): Row {
  return without(
    Object.fromEntries(
      field.columns.flatMap((column) => {
        const isSent =
          isKept(column) ||
          isLogged(column) ||
          column.key === field.rowsFrom?.keyedBy ||
          (isWritten(column) && !isSystemCell(column, row))

        return isSent ? [[column.key, row[column.key]]] : []
      })
    )
  )
}

// The types an upload button takes, as it has them itself.
const acceptedBy = (each: Field | Column) => {
  if ("pdfOnly" in each && each.pdfOnly) {
    return "application/pdf"
  }

  if ("pdfOrImage" in each && each.pdfOrImage) {
    return "application/pdf,image/*"
  }

  if ("picture" in each && each.picture) {
    return "image/png,image/jpeg"
  }

  return ("accept" in each && each.accept) || "image/*,video/*,application/pdf"
}

const isAccepted = (type: string, accept: string) =>
  accept
    .split(",")
    .map((kind) => kind.trim())
    .some((kind) =>
      kind.endsWith("/*") ? type.startsWith(kind.slice(0, -1)) : type === kind
    )

const drawingParts = z.object({ scene: z.string(), image: z.string() })

const gridValue = z.looseObject({
  own: z.record(z.string(), object).optional(),
  cells: z.record(z.string(), z.record(z.string(), object)).optional(),
})

export function answersOver({ tool, current, file, uploads }: Asked): Import {
  const { live } = current
  const known = new Map(fieldsOf(tool).map((field) => [field.key, field]))
  const spoken = spokenOf(file.fields)
  const values: JsonObject = {}
  const named: JsonObject = {}
  const errors: FieldError[] = []
  const notTaken = new Map<string, NotTaken>()

  const leaveOut = (answer: string, why: string) =>
    void notTaken.set(`${answer}\n${why}`, { answer, why })

  // The rows of each table that keeps its IDs, as the file has them: the stand-in of a
  // new one by the ID it has there, and its place.
  const newRows = new Map<
    string,
    Map<string, { waits: string; place: number }>
  >()

  let waiting = 0

  const waitingId = () => `new:${++waiting}`

  // Why an upload cannot be taken, if it cannot.
  function refusedFile(reference: string, accept: string): string | undefined {
    const id = fileIdOf(reference)
    const type = id === undefined ? undefined : uploads.get(id)

    if (type === undefined) {
      return reasons.notUploaded
    }

    return isAccepted(type, accept) ? undefined : reasons.wrongFile
  }

  function takenDrawing(value: JsonValue, held: Value, words: () => string) {
    const drawing = drawingParts.safeParse(value).data

    // Anything else is no drawing, which the check says.
    if (!drawing || isSame(value, held)) {
      return value
    }

    const why =
      refusedFile(drawing.scene, "application/json") ??
      refusedFile(drawing.image, "image/png")

    if (why === undefined) {
      return value
    }

    leaveOut(words(), why)

    return held
  }

  // What one field or cell holds after the import, when the file answers it. `held` is
  // what it holds now, and `parts` what the file names in it. A new type fails the type
  // check here until it has its place.
  function taken(
    each: Field | Column,
    value: JsonValue,
    held: Value,
    words: () => string,
    parts?: Spoken
  ): Value {
    switch (each.type) {
      case "text":
      case "longText":
      case "number":
      case "date":
      case "boolean":
      case "currency":
      case "percentage":
      case "time":
      case "select": {
        return value
      }

      case "fileLink": {
        const link = text.parse(value)

        if (!link.startsWith("file:") || value === held) {
          return value
        }

        const why = refusedFile(link, acceptedBy(each))

        if (why === undefined) {
          return value
        }

        leaveOut(words(), why)

        return held
      }

      case "drawing": {
        return takenDrawing(value, held, words)
      }

      case "checklist": {
        const answers = object.safeParse(value).data
        const now = cellsIn.parse(held)

        if (!answers) {
          return value
        }

        for (const key of Object.keys(answers)) {
          if (!each.items.includes(key)) {
            leaveOut(inOneLine(words(), key), reasons.noField)
          }
        }

        return without(
          Object.fromEntries(
            each.items.map((item) => [
              item,
              answers[item] ?? (parts?.has(item) ? undefined : now[item]),
            ])
          )
        )
      }

      case "list": {
        const items = z.array(object).safeParse(value).data

        if (!items) {
          return value
        }

        const now = rowsIn(held)

        return items.map((item, index) => {
          for (const key of Object.keys(item)) {
            if (!each.fields.some((part) => part.key === key)) {
              leaveOut(inOneLine(words(), key), reasons.noField)
            }
          }

          return without(
            Object.fromEntries(
              each.fields.map((part): [string, Value] => {
                const answer = item[part.key]
                const before = now[index]?.[part.key]

                if (answer === undefined || isEmpty(answer)) {
                  const isEmptied = part.key in item || parts?.has(part.key)

                  return [part.key, isEmptied ? undefined : before]
                }

                return [
                  part.key,
                  part.type === "drawing"
                    ? takenDrawing(answer, before, () =>
                        inOneLine(words(), part.label)
                      )
                    : answer,
                ]
              })
            )
          )
        })
      }

      // No screen of Academy has one, and its pictures are only ever copies of files of
      // the project. One that is not leaves the whole grid as it is.
      case "conceptGrid": {
        const links = JSON.stringify(value).match(/"file:[^"]*"/g) ?? []

        const why = links
          .map((link) =>
            refusedFile(link.slice(1, -1), "application/json,image/png")
          )
          .find((each) => each !== undefined)

        if (why === undefined || isSame(value, held)) {
          return value
        }

        leaveOut(words(), why)

        return held
      }

      case "scoreGrid": {
        return value
      }

      // Read row by row, below.
      case "table":
      case "itemGrid": {
        return value
      }

      // Never in a file, or never an answer.
      case "email":
      case "signature":
      case "instruction":
      case "staticList":
      case "pdfPreview":
      case "diagram": {
        return held
      }
    }
  }

  const picks = new Map(
    rowPicksOf(tool.fields).map((pick) => [
      `${pick.table}.${pick.column}`,
      pick,
    ])
  )

  // A pick of a row that is new here goes with it, by the row's stand-in.
  function pickedIn(
    table: string,
    column: string,
    value: JsonValue,
    words: () => string
  ) {
    const pick = picks.get(`${table}.${column}`)
    const held = someText.safeParse(value).data

    if (!pick || held === undefined) {
      return value
    }

    return (
      movedPicks(held, pick.isMultiple, (id) => {
        for (const from of pick.of) {
          const row = newRows.get(from)?.get(id)

          if (row) {
            return row.waits
          }
        }

        // Only a row of this very file could have such an ID, and none has.
        if (isWaiting(id)) {
          leaveOut(inOneLine(words(), id), reasons.goneRow)

          return ""
        }

        return undefined
      }) ?? held
    )
  }

  // One row of a table: the file's cells over those the row has now.
  function takenRow({
    field,
    row,
    held,
    index,
    shown,
    words,
  }: {
    field: TableField
    row: JsonObject
    held: JsonObject | undefined
    index: number
    // What the app shows in its worked-out cells.
    shown: JsonObject | undefined
    words: (cell: string) => string
  }) {
    const columns = known.get(field.key)?.columns ?? []
    const spokenColumns = spoken.get(field.key)?.parts
    const fixed = field.fixedRows?.[index] ?? {}
    const cells: JsonObject = {}
    const apps: Column[] = []

    for (const column of field.columns) {
      const { key } = column
      const value = row[key]
      const before = held?.[key]
      const isFixed = fixed[key] !== undefined

      if (isKept(column) || key === field.rowsFrom?.keyedBy) {
        continue
      }

      if (isFixed || !isWritten(column) || column.systemWhen) {
        apps.push(column)
      }

      if (isFixed) {
        if (column.type !== "pdfPreview") {
          cells[key] = numericTypes.includes(column.type)
            ? Number(fixed[key])
            : fixed[key]!
        }

        continue
      }

      // What the file never holds stays with its row.
      if (!columns.some((each) => each.key === key)) {
        if (before !== undefined && (isLogged(column) || isWritten(column))) {
          cells[key] = before
        }

        continue
      }

      if (!isWritten(column)) {
        continue
      }

      const named = spokenColumns?.get(key)

      const next =
        value === undefined || isEmpty(value)
          ? key in row || named
            ? undefined
            : before
          : pickedIn(
              field.key,
              key,
              taken(
                column,
                value,
                before,
                () => words(column.label),
                named?.parts
              ) ?? "",
              () => words(column.label)
            )

      if (next === undefined || isEmpty(next)) {
        continue
      }

      cells[key] = next
    }

    // Once the row is known: what a choice in it makes the app's, or leaves out.
    for (const column of field.columns) {
      const { key, label } = column
      const value = row[key]
      const isGiven = value !== undefined && !isEmpty(value)

      if (cells[key] === undefined && !isGiven) {
        continue
      }

      const isApps =
        apps.includes(column) &&
        (!column.systemWhen || isSystemCell(column, cells))

      if (isApps) {
        if (
          isGiven &&
          !isSame(value, fixed[key]) &&
          !isSame(value, held?.[key]) &&
          !isSame(value, shown?.[key]) &&
          !isSame(value, rowNumber(column, index))
        ) {
          leaveOut(
            words(label),
            columns.some((each) => each.key === key)
              ? reasons.appFills
              : reasons.noField
          )
        }

        if (column.systemWhen && fixed[key] === undefined) {
          delete cells[key]
        }

        continue
      }

      const why = isUnneededCell(field, index, column)
        ? reasons.notNeeded
        : isWritten(column) && !isUsed(column, cells)
          ? reasons.notUsed
          : undefined

      if (why !== undefined) {
        if (isGiven && !isSame(value, held?.[key])) {
          leaveOut(words(label), why)
        }

        delete cells[key]
      }
    }

    for (const key of Object.keys(row)) {
      const column = field.columns.find((each) => each.key === key)

      if (
        !column ||
        (isWritten(column) && !columns.some((each) => each.key === key))
      ) {
        leaveOut(
          inOneLine(field.label, spokenColumns?.get(key)?.label ?? key),
          reasons.noField
        )
      }
    }

    return cells
  }

  // Which rows of a table that keeps its IDs are new. Before any row is read, as a pick
  // may name a row of a table after its own.
  function giveStandIns(
    table: string,
    column: string,
    held: ReadonlySet<string>
  ) {
    const rows = z.array(z.json()).catch([]).parse(file.payload[table])
    const seen = new Set<string>()
    const news = new Map<string, { waits: string; place: number }>()

    const ids = rows.map((row, place) => {
      const id = cellsIn.parse(row)[column]
      const given = someText.safeParse(id).data ?? ""

      if (id !== undefined && id !== null && !someText.safeParse(id).success) {
        // No text, which the check says.
        return id
      }

      const isTwice = given !== "" && seen.has(given)

      if (isTwice) {
        errors.push({ field: table, row: place, column, message: TWICE })
      }

      if (held.has(given) && !isTwice) {
        seen.add(given)

        return given
      }

      const waits = waitingId()

      if (given !== "" && !isTwice) {
        seen.add(given)
        news.set(given, { waits, place })
      }

      return waits
    })

    newRows.set(table, news)

    return ids
  }

  const standIns = new Map<string, JsonValue[]>()

  for (const { table, column } of keptColumnsOf(tool.fields)) {
    const field = tool.fields.find(({ key }) => key === table)

    if (
      field &&
      isAnswered(field, current.values) &&
      file.payload[table] !== undefined
    ) {
      standIns.set(
        table,
        giveStandIns(
          table,
          column,
          new Set(
            rowsIn(current.values[table]).map((row) => text.parse(row[column]))
          )
        )
      )
    }
  }

  function takeTable(field: TableField, value: JsonValue) {
    const sent = z.array(z.json()).safeParse(value).data

    // No list, which the check says.
    if (!sent) {
      return { rows: value, names: value }
    }

    const held = shownRows(field, current.values[field.key])
    const shown = rowsIn(live[field.key])
    const keyedBy = field.rowsFrom?.keyedBy
    const kept = keptColumnsOf([field])[0]?.column

    let names: string[] | undefined

    // The rows by what the file calls them.
    const nameOf = (index: number) =>
      (names ??= rowNamesOf(field, rowsIn(value)))[index]

    const over = (index: number, before: number | undefined, at = index) =>
      takenRow({
        field,
        row: rowsIn([sent[index]!])[0]!,
        held: before === undefined ? undefined : held[before],
        shown: before === undefined ? undefined : shown[before],
        index: at,
        words: (cell) => inOneLine(field.label, nameOf(index), cell),
      })

    // The rows are those of another screen, whatever the file has.
    if (keyedBy !== undefined) {
      const places = new Map<string, number>()
      const added: Row[] = []

      // Made once: a file may name as many rows as the other screen has. Of two with one
      // key the first counts.
      const heldPlaces = new Map(
        held
          .map((row, place) => [text.parse(row[keyedBy]), place] as const)
          .toReversed()
      )

      rowsIn(value).forEach((row, index) => {
        const key = text.parse(row[keyedBy])
        const place = heldPlaces.get(key)

        if (key === "" && field.rowsFrom?.addRows) {
          added.push(over(index, undefined))
        } else if (key === "" || place === undefined) {
          leaveOut(
            inOneLine(field.label, key || nameOf(index)),
            reasons.goneRow
          )
        } else if (places.has(key)) {
          errors.push({
            field: field.key,
            row: place,
            column: keyedBy,
            message: TWICE,
          })
        } else {
          places.set(key, index)
        }
      })

      const rows = [
        ...held.map((row, place): Row => {
          const index = places.get(text.parse(row[keyedBy]))

          return index === undefined
            ? sentRow(field, row)
            : { [keyedBy]: row[keyedBy] ?? null, ...over(index, place, place) }
        }),
        ...added,
      ]

      return { rows, names: rows }
    }

    const isRow = (row: JsonValue) => object.safeParse(row).success

    if (kept !== undefined) {
      const ids = standIns.get(field.key) ?? []

      const places = new Map(
        held.map((row, place) => [text.parse(row[kept]), place])
      )

      const rows = sent.map((row, index): JsonValue => {
        const id = ids[index]!

        return isRow(row)
          ? { [kept]: id, ...over(index, places.get(text.parse(id))) }
          : row
      })

      return {
        rows,
        names: rows.map((row, index): JsonValue =>
          isRow(row)
            ? {
                ...object.parse(row),
                [kept]: object.parse(sent[index])[kept] ?? "",
              }
            : row
        ),
      }
    }

    const places = field.fixedRows
      ? sent.map((_, index) => (index < held.length ? index : undefined))
      : placesOf(field, held, rowsIn(value))

    const rows = sent.map((row, index) =>
      isRow(row) ? over(index, places[index]) : row
    )

    return { rows, names: rows }
  }

  // The place each row of the file has now, for a table whose rows have no ID.
  function placesOf(
    field: TableField,
    held: readonly JsonObject[],
    rows: readonly JsonObject[]
  ): (number | undefined)[] {
    const columns = (known.get(field.key)?.columns ?? []).filter(({ key }) => {
      const column = field.columns.find((each) => each.key === key)

      return (
        column &&
        isWritten(column) &&
        (spoken.get(field.key)?.parts.has(key) ||
          rows.some((row) => key in row))
      )
    })

    const textOf = (row: JsonObject) =>
      JSON.stringify(columns.map(({ key }) => plain(row[key]) ?? null))

    const places: (number | undefined)[] = rows.map(() => undefined)

    for (const { before, after } of matchedRows(
      held.map(textOf),
      rows.map(textOf)
    )) {
      if (after !== undefined) {
        places[after] = before
      }
    }

    return places
  }

  // A grid is read once every table is, as its rows and items may be theirs.
  function takeGrid(field: ItemGridField, value: JsonValue) {
    const given = gridValue.safeParse(value).data
    const isNamed = spoken.has(field.key)

    // No grid, which the check says.
    if (!given) {
      return { grid: value, names: value }
    }

    const now = itemGridOf(current.values[field.key])
    const worked = itemGridWorkedOf(live[workedKeyOf(field)])
    const isAdded = "added" in field.rows
    const addedRows = z.json().optional().parse(given.rows)
    const ownColumns = [...field.before, ...field.after]

    const rows = !isAdded
      ? undefined
      : isEmpty(addedRows)
        ? isNamed || "rows" in given
          ? undefined
          : now.rows
        : addedRows

    for (const key of Object.keys(given)) {
      if (!["own", "cells", ...(isAdded ? ["rows"] : [])].includes(key)) {
        leaveOut(
          inOneLine(field.label, key),
          key === "foot" ? reasons.appFills : reasons.noField
        )
      }
    }

    const sources = gridSourcesOf(field, {
      ...current.values,
      ...named,
      [field.key]: { rows: rows ?? null },
    })

    const rowNames = new Map(
      rowNamesOf(field, sources.rows).map((name, index) => [
        sources.rows[index]!.id,
        name,
      ])
    )

    const items = new Set(sources.items.map(({ id }) => id))

    // The cells of one row under one name, the file's over those it has now.
    function cellsOver(
      columns: readonly { key: string; label: string; type: string }[],
      {
        cells = {},
        before = {},
        shown = {},
        gone,
        words,
      }: {
        cells?: JsonObject
        before?: Readonly<Record<string, JsonValue>>
        shown?: Readonly<Record<string, string>>
        // What is no longer there of what holds them, if anything.
        gone: string | undefined
        words: (cell: string) => string
      }
    ): Row {
      for (const key of Object.keys(cells)) {
        if (!columns.some((column) => column.key === key)) {
          leaveOut(inOneLine(field.label, key), reasons.noField)
        }
      }

      return without(
        Object.fromEntries(
          columns.map(({ key, label, type }): [string, Value] => {
            const answer = cells[key]
            const isGiven = answer !== undefined && !isEmpty(answer)

            if (type === "worked") {
              if (isGiven && !isSame(answer, shown[key])) {
                leaveOut(words(label), reasons.appFills)
              }

              return [key, undefined]
            }

            if (!isGiven) {
              return [key, isNamed || key in cells ? undefined : before[key]]
            }

            if (gone !== undefined && !isSame(answer, before[key])) {
              leaveOut(inOneLine(field.label, gone), reasons.goneRow)

              return [key, before[key]]
            }

            return [key, answer]
          })
        )
      )
    }

    const filled = <Held extends object>(held: Record<string, Held>) =>
      Object.fromEntries(
        Object.entries(held).filter(([, each]) => Object.keys(each).length > 0)
      )

    const keysOf = <One, Other>(
      one: Readonly<Record<string, One>> = {},
      other: Readonly<Record<string, Other>> = {}
    ) => [...new Set([...Object.keys(one), ...Object.keys(other)])]

    const own = filled(
      Object.fromEntries(
        keysOf(given.own, now.own).map((row) => [
          row,
          cellsOver(ownColumns, {
            cells: given.own?.[row],
            before: now.own[row],
            shown: worked.own?.[row],
            gone: rowNames.has(row) ? undefined : row,
            words: (cell) =>
              inOneLine(field.label, rowNames.get(row) ?? row, cell),
          }),
        ])
      )
    )

    const cells = filled(
      Object.fromEntries(
        keysOf(given.cells, now.cells).map((item) => [
          item,
          filled(
            Object.fromEntries(
              keysOf(given.cells?.[item], now.cells[item]).map((row) => [
                row,
                cellsOver(field.cells, {
                  cells: given.cells?.[item]?.[row],
                  before: now.cells[item]?.[row],
                  shown: worked.cells[item]?.[row],
                  gone: !items.has(item)
                    ? item
                    : rowNames.has(row)
                      ? undefined
                      : row,
                  words: (cell) =>
                    inOneLine(
                      field.label,
                      rowNames.get(row) ?? row,
                      `${item} ${cell}`
                    ),
                }),
              ])
            )
          ),
        ])
      )
    )

    if (
      rows === undefined &&
      Object.keys(own).length === 0 &&
      Object.keys(cells).length === 0
    ) {
      return undefined
    }

    // A new row has no ID yet, so its answers go under its place in its table.
    const placed = (follows: (table: string) => boolean) => {
      const ids = new Map(
        [...newRows].flatMap(([table, news]) =>
          follows(table)
            ? [...news].map(
                ([id, { place }]) => [id, idAtPlace(place)] as const
              )
            : []
        )
      )

      return <Held>(held: Record<string, Held>) =>
        Object.fromEntries(
          Object.entries(held).map(([id, each]) => [ids.get(id) ?? id, each])
        )
    }

    const byItem = placed((table) => itemsFollow(field, table))
    const byRow = placed((table) => rowsFollow(field, table))

    const listed = (answers: JsonObject): JsonObject =>
      rows === undefined ? answers : { rows, ...answers }

    return {
      grid: listed({
        own: byRow(own),
        cells: byItem(
          Object.fromEntries(
            Object.entries(cells).map(([item, held]) => [item, byRow(held)])
          )
        ),
      }),
      names: listed({ own, cells }),
    }
  }

  function keep(key: string, value: Value, names: Value = value) {
    if (value !== undefined && !isEmpty(value)) {
      values[key] = value
      named[key] = names!
    }
  }

  for (const key of Object.keys(file.payload)) {
    if (!known.has(key)) {
      leaveOut(spoken.get(key)?.label ?? key, reasons.noField)
    }
  }

  const exported = answersIn(current.values, [...known.values()])
  const shownAll: JsonObject = { ...fixedValues(tool), ...live }

  // The grids come last, but what is left out is said in the order of the screen.
  const grids: ItemGridField[] = []

  for (const field of tool.fields) {
    const { key, label } = field
    const value = file.payload[key]
    const held = current.values[key]

    if (!isAnswered(field, current.values)) {
      if (
        known.has(key) &&
        value !== undefined &&
        !isEmpty(value) &&
        !isSame(value, exported[key]) &&
        !isSame(value, shownAll[key])
      ) {
        leaveOut(label, reasons.appFills)
      }

      continue
    }

    // Not in the file at all, or never in one: as it is on the screen.
    if (!known.has(key) || (!(key in file.payload) && !spoken.has(key))) {
      keep(
        key,
        field.type === "table" && held !== undefined
          ? rowsIn(held).map((row) => sentRow(field, row))
          : held
      )

      continue
    }

    if (value === undefined || isEmpty(value)) {
      // The rows of another screen stay, each without its answers.
      if (field.type === "table" && field.rowsFrom) {
        const { rows, names } = takeTable(
          field,
          rowsIn(held).map((row) => ({
            [field.rowsFrom!.keyedBy]: row[field.rowsFrom!.keyedBy] ?? null,
          }))
        )

        keep(key, rows, names)
      }

      continue
    }

    if (field.type === "table") {
      const { rows, names } = takeTable(field, value)

      keep(key, rows, names)
    } else if (field.type === "itemGrid") {
      grids.push(field)
    } else {
      keep(
        key,
        taken(field, value, held, () => label, spoken.get(key)?.parts)
      )
    }
  }

  for (const field of grids) {
    const read = takeGrid(field, file.payload[field.key]!)

    keep(field.key, read?.grid, read?.names)
  }

  return { values, named, errors, notTaken: [...notTaken.values()] }
}
