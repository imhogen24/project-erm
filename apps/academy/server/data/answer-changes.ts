import type { JsonObject, JsonValue } from "@imhogen/engine/db/schema"
import {
  conceptGridOf,
  conceptNameAt,
} from "@imhogen/engine/fields/concept-grid"
import { drawingOfValue } from "@imhogen/engine/fields/drawing-value"
import { fileIdOf } from "@imhogen/engine/fields/file-reference"
import {
  gridSourcesOf,
  isGridPick,
  itemGridOf,
  pickText,
  type GridAnswer,
  type GridItem,
} from "@imhogen/engine/fields/item-grid"
import { keptColumnsOf } from "@imhogen/engine/fields/kept-ids"
import { itemLabel } from "@imhogen/engine/fields/list-cell"
import { picksOf, pickName } from "@imhogen/engine/fields/multi-pick"
import { groupTitle, scoreGridOf } from "@imhogen/engine/fields/score-grid"
import { cellLabel, isSystemCell } from "@imhogen/engine/fields/used-cells"
import {
  inOneLine,
  rowNamesOf,
  rowsIn,
} from "@imhogen/engine/records/error-words"
import {
  isWritten,
  type Column,
  type Field,
  type ToolDefinition,
} from "@imhogen/engine/tools/define-tool"
import { isDeepStrictEqual } from "node:util"
import { z } from "zod"

import type { AnswerChange, ChangedCell, FieldChanges } from "@/lib/import-data"
import { matchedRows, type RowPair } from "@/lib/matched-rows"
import { plain, shownAnswer } from "@/server/phases/changed-fields"

import { isAnswered, shownRows } from "./import-answers"
import { fieldsOf } from "./screen-fields"

// What differs between two sets of answers of one screen, as people read it: row by row,
// for every type of field. `differingFields` only says which fields do.

export type Answers = {
  values: JsonObject
  // The names of the uploaded files, by their IDs.
  files: ReadonlyMap<string, string>
}

type Value = JsonValue | undefined

type TableField = Extract<Field, { type: "table" }>

type ItemGridField = Extract<Field, { type: "itemGrid" }>

type Sides<Of> = { before: Of; after: Of }

const text = z.string().catch("")

const object = z.record(z.string(), z.json()).catch({})

const isSame = (one: Value, other: Value) =>
  isDeepStrictEqual(plain(one), plain(other))

const isEmptyValue = (value: Value) => plain(value) === undefined

// A value as text, for one of a wrong type too.
function answerText(each: Field | Column, value: Value): string {
  const shown = shownAnswer(each, value) ?? ""

  return each.type === "select" && each.showsNames
    ? picksOf(shown)
        .map((pick) => pickName(each, pick))
        .join(", ")
    : shown
}

// The name of an upload, a link as it was typed, "" for none.
function fileName(value: Value, files: Answers["files"]): string {
  const link = drawingOfValue(value)?.image ?? text.parse(value)
  const id = fileIdOf(link)

  return id === undefined ? link : (files.get(id) ?? "")
}

function whatHappened({ before, after }: Sides<Value>) {
  if (isEmptyValue(before)) {
    return "Added"
  }

  return isEmptyValue(after) ? "Removed" : "Replaced"
}

const fileText = (value: Value, files: Answers["files"]) =>
  isEmptyValue(value) ? "" : fileName(value, files) || "A file"

// The parts of one cell that differ, "" for no answer. With `isWhole` it is a cell of a
// new or a removed row, which has nothing to compare: only what it holds.
function cellsOf(
  each: Field | Column,
  label: string,
  { before, after }: Sides<Value>,
  files: Sides<Answers["files"]>,
  isWhole = false
): ChangedCell[] {
  if (isSame(before, after)) {
    return []
  }

  const changed = (now: string, was: string): ChangedCell[] =>
    isWhole ? [{ label, now: now || was }] : [{ label, now, was }]

  const ofFile = (one: Value, other: Value, called: string): ChangedCell => {
    const [shown, from] = isEmptyValue(other)
      ? [one, files.before]
      : [other, files.after]

    const name = fileText(shown, from)

    return {
      label: called,
      now: isWhole
        ? name
        : `${whatHappened({ before: one, after: other })}: ${name}`,
    }
  }

  switch (each.type) {
    case "text":
    case "longText":
    case "email":
    case "number":
    case "currency":
    case "percentage":
    case "date":
    case "time":
    case "select":
    case "boolean": {
      return changed(answerText(each, after), answerText(each, before))
    }

    case "fileLink":
    case "drawing": {
      return [ofFile(before, after, label)]
    }

    case "checklist": {
      const [was, now] = [object.parse(before), object.parse(after)]

      const shown = (value: Value) =>
        shownAnswer({ type: "boolean" }, value) ?? ""

      return each.items.flatMap((item) =>
        isSame(was[item], now[item])
          ? []
          : [
              {
                label: item,
                now: shown(now[item]) || (isWhole ? shown(was[item]) : ""),
                ...(!isWhole && { was: shown(was[item]) }),
              },
            ]
      )
    }

    case "list": {
      const [was, now] = [rowsIn(before), rowsIn(after)]

      return Array.from(
        { length: Math.max(was.length, now.length) },
        (_, index) =>
          each.fields.flatMap((part): ChangedCell[] => {
            const [old, next] = [was[index]?.[part.key], now[index]?.[part.key]]
            const called = `${label}, ${itemLabel(undefined, index, each.labels)}`

            if (isSame(old, next)) {
              return []
            }

            if (part.type === "drawing") {
              return [ofFile(old, next, inOneLine(called, part.label))]
            }

            return isWhole
              ? [{ label: called, now: text.parse(next) || text.parse(old) }]
              : [{ label: called, now: text.parse(next), was: text.parse(old) }]
          })
      ).flat()
    }

    // Never a cell, or never an answer.
    case "table":
    case "itemGrid":
    case "scoreGrid":
    case "conceptGrid":
    case "signature":
    case "instruction":
    case "staticList":
    case "pdfPreview":
    case "diagram": {
      return []
    }
  }
}

// The columns people answer, in their order, that a data file has.
function answeredColumns(field: TableField): Column[] {
  const held = new Set(
    fieldsOf({ fields: [field] })[0]?.columns?.map(({ key }) => key)
  )

  return field.columns.filter(
    (column) => isWritten(column) && held.has(column.key)
  )
}

type Pairs = { pairs: RowPair[]; isMoved: boolean }

// Which row of the one is which of the other, in the order they are shown.
function pairsOf(
  field: TableField,
  columns: readonly Column[],
  { before, after }: Sides<JsonObject[]>
): Pairs {
  const known =
    keptColumnsOf([field])[0]?.column ??
    field.rowsFrom?.keyedBy ??
    (field.fixedRows ? null : undefined)

  if (known === null) {
    return {
      pairs: Array.from(
        { length: Math.max(before.length, after.length) },
        (_, place): RowPair =>
          place >= after.length
            ? { before: place }
            : place >= before.length
              ? { after: place }
              : { before: place, after: place }
      ),
      isMoved: false,
    }
  }

  if (known !== undefined) {
    const ids = (rows: JsonObject[]) =>
      rows.map((row) => text.parse(row[known]))

    const [old, now] = [ids(before), ids(after)]
    const places = new Map(old.map((id, place) => [id, place]))
    const stays = new Set(now)
    const pairs: RowPair[] = []
    let next = 0

    // The removed rows that stood before this one.
    const removedUntil = (place: number) => {
      for (; next < place; next += 1) {
        if (!stays.has(old[next]!)) {
          pairs.push({ before: next })
        }
      }
    }

    now.forEach((id, place) => {
      const was = places.get(id)

      if (was === undefined) {
        pairs.push({ after: place })
      } else {
        removedUntil(was)
        pairs.push({ before: was, after: place })
      }
    })
    removedUntil(old.length)

    const kept = now.flatMap((id) => places.get(id) ?? [])

    return {
      pairs,
      isMoved: kept.some(
        (place, index) => index > 0 && place < kept[index - 1]!
      ),
    }
  }

  // Rows with nothing in them say nothing, so none is a change.
  const written = (rows: JsonObject[]) =>
    rows.flatMap((row, place) => {
      const cells = columns.map(({ key }) => plain(row[key]) ?? null)

      return cells.every((cell) => cell === null)
        ? []
        : [{ place, said: JSON.stringify(cells) }]
    })

  const [old, now] = [written(before), written(after)]
  const [olds, nows] = [old, now].map((rows) => rows.map(({ said }) => said))

  if (
    !isDeepStrictEqual(olds, nows) &&
    isDeepStrictEqual(olds!.toSorted(), nows!.toSorted())
  ) {
    return { pairs: [], isMoved: true }
  }

  return {
    pairs: matchedRows(olds!, nows!).map((pair): RowPair => {
      if (pair.after === undefined) {
        return { before: old[pair.before]!.place }
      }

      return pair.before === undefined
        ? { after: now[pair.after]!.place }
        : { before: old[pair.before]!.place, after: now[pair.after]!.place }
    }),
    isMoved: false,
  }
}

const anotherOrder: AnswerChange = {
  note: "The rows are in another order",
  cells: [],
}

function tableChanges(
  field: TableField,
  { before, after }: Sides<Answers>
): AnswerChange[] {
  const columns = answeredColumns(field)
  const old = shownRows(field, before.values[field.key])
  const now = shownRows(field, after.values[field.key])

  const { pairs, isMoved } = pairsOf(field, columns, {
    before: old,
    after: now,
  })

  const names = {
    before: rowNamesOf(field, old),
    after: rowNamesOf(field, now),
  }

  const files = { before: before.files, after: after.files }

  const rows = pairs.flatMap((pair): AnswerChange[] => {
    const was = pair.before === undefined ? undefined : old[pair.before]
    const is = pair.after === undefined ? undefined : now[pair.after]
    const row = is ?? was ?? {}
    const isWhole = !was || !is

    const cells = columns.flatMap((column) =>
      isSystemCell(column, row) ||
      field.fixedRows?.[pair.after ?? pair.before]?.[column.key] !== undefined
        ? []
        : cellsOf(
            column,
            cellLabel(column, row),
            { before: was?.[column.key], after: is?.[column.key] },
            files,
            isWhole
          )
    )

    const name =
      pair.after === undefined
        ? names.before[pair.before]
        : names.after[pair.after]

    if (isWhole) {
      return [{ name, note: is ? "New row" : "Removed", cells }]
    }

    return cells.length > 0 ? [{ name, cells }] : []
  })

  return isMoved ? [...rows, anotherOrder] : rows
}

const gridText = (held: GridAnswer | undefined) =>
  isGridPick(held) ? pickText(held) : String(held ?? "")

function itemGridChanges(
  field: ItemGridField,
  { before, after }: Sides<Answers>
): AnswerChange[] {
  const sideOf = ({ values }: Answers) => {
    const { items, rows } = gridSourcesOf(field, values)

    return {
      items,
      rows,
      itemIds: new Set(items.map(({ id }) => id)),
      rowIds: new Set(rows.map(({ id }) => id)),
      names: rowNamesOf(field, rows),
      value: itemGridOf(values[field.key]),
    }
  }

  const [old, now] = [sideOf(before), sideOf(after)]

  // Those there are now, then those that went.
  const both = <Of extends { id: string }>(
    news: Of[],
    olds: Of[],
    ids: ReadonlySet<string>
  ) => [...news, ...olds.filter(({ id }) => !ids.has(id))]

  // The items that hold something in a row, on either side. A long list of rows under a
  // long list of items is mostly empty.
  const itemsOfRow = new Map<string, GridItem[]>()

  for (const item of both(now.items, old.items, now.itemIds)) {
    const held = new Set(
      [old, now].flatMap(({ value }) => Object.keys(value.cells[item.id] ?? {}))
    )

    for (const row of held) {
      const items = itemsOfRow.get(row)

      if (items) {
        items.push(item)
      } else {
        itemsOfRow.set(row, [item])
      }
    }
  }

  const isAdded = "added" in field.rows

  const rows = both(
    now.rows.map(({ id }, index) => ({ id, name: now.names[index] })),
    old.rows.map(({ id }, index) => ({ id, name: old.names[index] })),
    now.rowIds
  )

  const changes = rows.flatMap(({ id, name }): AnswerChange[] => {
    const own = (columns: typeof field.before) =>
      columns.flatMap(({ key, label, type }): ChangedCell[] => {
        const [was, is] = [old.value.own[id]?.[key], now.value.own[id]?.[key]]

        const shown = (value: typeof was) =>
          type === "worked" ? "" : (shownAnswer({ type }, value) ?? "")

        return isSame(was, is) || type === "worked"
          ? []
          : [{ label, now: shown(is), was: shown(was) }]
      })

    const cells = [
      ...own(field.before),
      ...(itemsOfRow.get(id) ?? []).flatMap((item) =>
        field.cells.flatMap(({ key, label }): ChangedCell[] => {
          const was = old.value.cells[item.id]?.[id]?.[key]
          const is = now.value.cells[item.id]?.[id]?.[key]

          return isSame(was, is)
            ? []
            : [
                {
                  under: `${item.id} ${item.name}`.trim(),
                  label,
                  now: gridText(is),
                  was: gridText(was),
                },
              ]
        })
      ),
      ...own(field.after),
    ]

    const isNew = !old.rowIds.has(id)
    const isGone = !now.rowIds.has(id)

    const note = !isAdded
      ? undefined
      : isNew
        ? "New row"
        : isGone
          ? "Removed"
          : undefined

    return cells.length === 0
      ? []
      : [{ name, ...(note !== undefined && { note }), cells }]
  })

  const order = ({ rows: from }: typeof old, other: typeof old) =>
    from.flatMap(({ id }) => (other.rowIds.has(id) ? [id] : []))

  return isAdded && !isDeepStrictEqual(order(old, now), order(now, old))
    ? [...changes, anotherOrder]
    : changes
}

type GridRow = { name: string; cells: Required<Omit<ChangedCell, "was">>[] }

// The rows of a grid that both sides have by their place, each cell as text.
function rowsByPlace({ before, after }: Sides<GridRow[]>): AnswerChange[] {
  return Array.from(
    { length: Math.max(before.length, after.length) },
    (_, index): AnswerChange[] => {
      const [was, is] = [before[index]?.cells ?? [], after[index]?.cells ?? []]

      const cells = Array.from(
        { length: Math.max(was.length, is.length) },
        (__, at): ChangedCell[] => {
          const [old, now] = [was[at], is[at]]
          const { label, under } = (now ?? old)!

          return (old?.now ?? "") === (now?.now ?? "")
            ? []
            : [{ label, under, now: now?.now ?? "", was: old?.now ?? "" }]
        }
      ).flat()

      return cells.length === 0
        ? []
        : [{ name: (after[index] ?? before[index])!.name, cells }]
    }
  ).flat()
}

const scoreGridRows = (
  field: Extract<Field, { type: "scoreGrid" }>,
  value: Value
): GridRow[] => {
  const grid = scoreGridOf(value)
  const { decision, remarks } = field.summary

  const titles = grid.groups.map((_, index) => groupTitle(field, grid, index))

  return [
    ...field.rows.map((name, row) => ({
      name,
      cells: grid.groups.flatMap(({ scores }, group) =>
        field.scores.map(({ key, label }) => ({
          under: titles[group]!,
          label,
          now: String(scores[row]?.[key] ?? ""),
        }))
      ),
    })),
    ...grid.groups.map((group, index) => ({
      name: titles[index]!,
      cells: [
        { under: "", label: decision.label, now: group.decision ?? "" },
        { under: "", label: remarks.label, now: group.remarks ?? "" },
      ],
    })),
  ]
}

const conceptGridRows = (
  field: Extract<Field, { type: "conceptGrid" }>,
  value: Value,
  files: Answers["files"]
): GridRow[] => {
  const { rows, concepts, remarks = [] } = conceptGridOf(value)

  return rows.map(({ name }, row) => ({
    name,
    cells: [
      ...concepts.flatMap(({ cells }, index) => {
        const under = conceptNameAt(field.conceptName, index)

        return [
          { under, label: "Pick", now: cells[row]?.pick ?? "" },
          {
            under,
            label: "Picture",
            now: fileText(cells[row]?.picture, files),
          },
        ]
      }),
      { under: "", label: field.remarks.label, now: remarks[row] ?? "" },
    ],
  }))
}

// The changes in one field. A new type fails the type check here until it has its place.
function changesIn(field: Field, sides: Sides<Answers>): AnswerChange[] {
  const { before, after } = sides

  const both = {
    before: before.values[field.key],
    after: after.values[field.key],
  }

  const files = { before: before.files, after: after.files }

  switch (field.type) {
    case "text":
    case "longText":
    case "email":
    case "number":
    case "currency":
    case "percentage":
    case "date":
    case "time":
    case "select":
    case "boolean": {
      // The field's own name is over it already.
      return cellsOf(field, "", both, files).map(({ now, was }) => ({
        cells: [{ now, was }],
      }))
    }

    case "fileLink":
    case "drawing": {
      if (isSame(both.before, both.after)) {
        return []
      }

      const now = isEmptyValue(both.after)
        ? fileName(both.before, files.before)
        : fileName(both.after, files.after)

      return [{ note: whatHappened(both), cells: now === "" ? [] : [{ now }] }]
    }

    case "checklist": {
      const cells = cellsOf(field, "", both, files)

      return cells.length > 0 ? [{ cells }] : []
    }

    case "table": {
      return tableChanges(field, sides)
    }

    case "itemGrid": {
      return itemGridChanges(field, sides)
    }

    case "scoreGrid": {
      return rowsByPlace({
        before: scoreGridRows(field, both.before),
        after: scoreGridRows(field, both.after),
      })
    }

    case "conceptGrid": {
      return rowsByPlace({
        before: conceptGridRows(field, both.before, files.before),
        after: conceptGridRows(field, both.after, files.after),
      })
    }

    case "signature":
    case "instruction":
    case "staticList":
    case "pdfPreview":
    case "diagram": {
      return []
    }
  }
}

// The changes in what people answer, by field, in the order of the screen.
export const answerChanges = (
  { fields }: Pick<ToolDefinition, "fields">,
  sides: Sides<Answers>
): FieldChanges[] =>
  fields.flatMap((field) => {
    if (field.hidden || !isAnswered(field, sides.after.values)) {
      return []
    }

    const changes = changesIn(field, sides)

    return changes.length === 0
      ? []
      : [{ field: field.key, label: field.label, changes }]
  })
