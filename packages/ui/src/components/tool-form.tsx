"use client"

import { Fragment, useEffect, useRef, useState, type ReactNode } from "react"
import { Controller, useForm, useWatch } from "react-hook-form"
import { z } from "zod"

import {
  FieldControl,
  checklistFlags,
  flagsOf,
  textOf,
  type RawCell,
  type RawRow,
  type RawValue,
} from "@imhogen/ui/components/field-control"
import { ConceptGrid } from "@imhogen/ui/components/concept-grid"
import { ScoreGrid } from "@imhogen/ui/components/score-grid"
import { DiagramField } from "@imhogen/ui/components/diagram-field"
import { DrawingField } from "@imhogen/ui/components/drawing-field"
import { FileCell } from "@imhogen/ui/components/file-cell"
import { useRowComments } from "@imhogen/ui/components/row-comments"
import {
  ActionButton,
  SheetActions,
} from "@imhogen/ui/components/sheet-actions"
import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { PdfPreviewField } from "@imhogen/ui/components/pdf-preview-field"
import { RowBlocks } from "@imhogen/ui/components/row-blocks"
import { TableEditor } from "@imhogen/ui/components/table-editor"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@imhogen/ui/components/ui/field"
import type { JsonObject } from "@imhogen/engine/db/schema"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import { widthsOf, type ColumnKind } from "@imhogen/ui/lib/column-widths"
import { drawingOf, fieldsDrawnFrom } from "@imhogen/engine/fields/diagrams"
import {
  drawingOfText,
  drawingOfValue,
  drawingValue,
} from "@imhogen/engine/fields/drawing-value"
import { conceptGridOf } from "@imhogen/engine/fields/concept-grid"
import {
  scoreGridOf,
  type ScoreGridValue,
} from "@imhogen/engine/fields/score-grid"
import { listItems, listItemsOfText } from "@imhogen/engine/fields/list-cell"
import { fileIdOf } from "@imhogen/engine/fields/file-reference"
import {
  amountFollowersOf,
  followedAmount,
  followedDate,
  followersOf,
  alignApplied,
  cellFollowerOf,
  followRows,
  nextFollowed,
  type AppliedCells,
  rowFollowersOf,
} from "@imhogen/engine/fields/follow-dates"
import { newRow, startingFixedRows } from "@imhogen/engine/fields/fixed-rows"
import {
  isKept,
  keptColumnsOf,
  numberOfId,
  isWaiting,
  shownIds,
  waitingId,
} from "@imhogen/engine/fields/kept-ids"
import {
  ownIdPicksOf,
  withOwnRows,
  withPickedIds,
} from "@imhogen/engine/fields/own-rows"
import {
  isGridLocked,
  lockedColumnsOf,
} from "@imhogen/engine/fields/locked-columns"
import { isSystemCell, isWarningText } from "@imhogen/engine/fields/used-cells"
import { chartValues } from "@imhogen/ui/lib/chart-values"
import { headingOf } from "@imhogen/ui/lib/headings"
import {
  withFollowedIds,
  withOtherIds,
  type GivenIds,
} from "@imhogen/ui/lib/kept-rows"
import { keptPartsOf, useFormSteps } from "@imhogen/ui/lib/use-form-steps"
import { cn } from "@imhogen/ui/lib/utils"
import {
  amountOf,
  computedCells,
  hasComputedColumns,
} from "@imhogen/engine/fields/computed-columns"
import { useRecordApp } from "@imhogen/ui/components/record-app"
import {
  peopleColumnSources,
  withColumnPeople,
  withNamesHeld,
  stalePicks,
} from "@imhogen/engine/fields/people-columns"
import {
  fieldFills,
  fillFields,
  type Fills,
} from "@imhogen/engine/tools/placeholders"
import { sendsBackOnSubmit } from "@imhogen/engine/fields/send-back"
import {
  shownFromSources,
  shownFromValues,
} from "@imhogen/engine/fields/shown-from"
import { shownFields } from "@imhogen/engine/fields/skippable"
import type {
  CellValue,
  FieldValue,
  FormValues,
  TableRow,
} from "@imhogen/engine/fields/values"
import type {
  Column,
  Field as ToolField,
  ItemGridField,
  TableField,
  ToolDefinition,
} from "@imhogen/engine/tools/define-tool"
import type { ConceptGridValue } from "@imhogen/engine/fields/concept-grid"
import {
  gridSourcesOf,
  itemGridOf,
  itemGridsOf,
  itemGridToSave,
  itemGridWorkedOf,
  itemsFollow,
  rowsFollow,
  workedKeyOf,
  type ItemGridValue,
} from "@imhogen/engine/fields/item-grid"
import { ItemGrid } from "@imhogen/ui/components/item-grid"
import type { FieldError as ToolFieldError } from "@imhogen/engine/records/validate"
import type { ConceptGridRowOptions } from "@imhogen/engine/fields/concept-grid"
import {
  sameRow,
  type RowSignature,
} from "@imhogen/engine/fields/row-signature"

type Props = {
  tool: ToolDefinition
  values: FormValues
  // What the system fills into the [bracketed] names of fixed text. The names
  // filled from the tool's own fields follow what is typed.
  fills?: Fills
  // What the server found wrong. The form only shows it: one message under a
  // field, or under the exact cell of a table.
  errors?: ToolFieldError[]
  // The ID of each row added here since it was saved, by its stand-in.
  given?: GivenIds
  onSave: (values: FormValues) => void
  onSubmit: (values: FormValues) => void
  // A record that cannot be edited shows its values, with the fields disabled
  // and no Save or Submit.
  readOnly?: boolean
  // The signature fields this person may sign now, and what Sign does. A
  // signature is never typed, so Sign stays usable on a read-only record.
  signable?: readonly string[]
  // Signing hands over what is on screen too, so it can be saved first.
  onSign?: (key: string, values: FormValues) => void
  // The rows' signatures this person may give now, such as a technician's
  // own row of a submitted D8.3, and what Sign on a row does.
  signableRows?: readonly RowSignature[]
  onSignRow?: (cell: RowSignature) => void
  // Set while something is being sent, so a button is not pressed twice.
  pending?: boolean
  // Set while what is typed would be lost, so nothing can be typed or pressed.
  inert?: boolean
  // The saved record, so a stored file link can be opened through it.
  recordId?: string
  // What the last action said, or how saving is going, and any buttons that
  // belong after Submit, such as Approve. Both sit in the sheet's action row.
  message?: string
  extraActions?: ReactNode
  // Fields shown but not changed in this form, such as the approver's own
  // fields for the writer.
  heldBack?: readonly string[]
  // A tool that a step of its own locks, such as D1.4's Send, has no Submit.
  submits?: boolean
  // Per-row pick options for conceptGrid fields, by field key.
  conceptOptions?: Map<string, ConceptGridRowOptions>
  // Put before every HTML id, for a form that is on the page beside another, such as
  // one in a panel over a sheet. Ends in its own separator, such as "minutes-".
  idPrefix?: string
}

// A run of plain fields shares one box of rows. A table, a checklist and the
// blocks that are only shown each get a box of their own.
type Section =
  | { kind: "rows"; fields: ToolField[]; title?: string }
  | { kind: "group"; field: ToolField }
  | { kind: "pair"; fields: [ToolField, ToolField] }

// Single fields that take a whole line of the details box.
const wholeLine = ["longText", "pdfPreview", "signature", "file", "fileLink"]

// A PDF preview is a row of its box, as one appendix among others. A
// signature in a section is a row of that section, so the section stays one
// box; a signature on its own is a box of its own.
function isGroup(field: ToolField) {
  if (field.type === "signature") {
    return !field.section
  }

  // An instruction titled with its section, such as D11.4's "By signing
  // this document", opens that section's box.
  if (field.type === "instruction" && field.label === field.section) {
    return false
  }

  return (
    field.type === "table" ||
    field.type === "checklist" ||
    field.type === "drawing" ||
    field.type === "conceptGrid" ||
    field.type === "scoreGrid" ||
    field.type === "itemGrid" ||
    (readOnlyTypes.includes(field.type) && field.type !== "pdfPreview")
  )
}

// How wide a column of a row grid is, from the fields under it: a choice,
// a signature with its Sign button, or a date to pick.
function gridKind(fields: ToolField[], column: string): ColumnKind {
  const types = fields.flatMap((field) =>
    field.inRow?.column === column ? [field.type] : []
  )

  if (types.includes("signature")) {
    return "document"
  }

  return types.includes("date") ? "date" : "standard"
}

// How wide a column of a table the app works out is: a number is short.
const workedKind = (column: Column): ColumnKind =>
  column.type === "number" || (column.type === "text" && column.isShort)
    ? "short"
    : column.type === "select"
      ? "standard"
      : column.type === "longText"
        ? "long"
        : "text"

// A cell of a table the app works out. A word stays whole in a table, which scrolls when
// its columns do not fit, and a long text keeps room for a few words to a line. A bad
// result is in red, as in a table that is typed in.
function WorkedCell({ column, text }: { column: Column; text: string }) {
  const isBad = column.type === "select" && column.tones?.[text] === "bad"

  return (
    <span
      data-tone={isBad ? "bad" : undefined}
      className={cn(
        "text-base break-words",
        column.type === "longText" && "@xl:min-w-44",
        isBad && "fixed-cell"
      )}
    >
      {text}
    </span>
  )
}

// Fields that act on a locked record: a PDF opens and a signature is given.
const actsWhenLocked = ["pdfPreview", "signature"]

function sectionsOf(fields: ToolField[]): Section[] {
  const sections: Section[] = []

  for (const field of fields) {
    const last = sections.at(-1)

    if (
      field.type === "table" &&
      field.beside &&
      last?.kind === "group" &&
      last.field.type === "table"
    ) {
      sections[sections.length - 1] = {
        kind: "pair",
        fields: [last.field, field],
      }
    } else if (isGroup(field)) {
      sections.push({ kind: "group", field })
    } else if (last?.kind === "rows" && last.title === field.section) {
      last.fields.push(field)
    } else {
      sections.push({ kind: "rows", fields: [field], title: field.section })
    }
  }

  return sections
}

// A tool in parts (`parts`, as CATK1.6's a and b were) draws each part's
// sections under its title, in the order the fields come; sections of no
// part, such as the reference documents, are drawn as they are.
function partsOf(
  tool: ToolDefinition,
  sections: Section[]
): { part?: { key: string; title: string }; sections: Section[] }[] {
  const blocks: {
    part?: { key: string; title: string }
    sections: Section[]
  }[] = []

  for (const section of sections) {
    const first = section.kind === "group" ? section.field : section.fields[0]
    const part = tool.parts?.find((each) => each.key === first.part)
    const last = blocks.at(-1)

    if (last && last.part?.key === part?.key) {
      last.sections.push(section)
    } else {
      blocks.push({ part, sections: [section] })
    }
  }

  return blocks
}

const liveText = z.string().optional().catch(undefined)

const jsonRows = z.array(z.record(z.string(), z.json())).catch([])

const liveRow = z.array(z.record(z.string(), z.unknown())).catch([])

// Shown in the form but never written, so they never leave it.
const readOnlyTypes = [
  "instruction",
  "staticList",
  "signature",
  "pdfPreview",
  "diagram",
]

const numeric = ["number", "currency", "percentage"]

// These always send what they hold, even when it is empty.
const plainTypes = ["text", "longText", "date", "boolean", "select"]

const savedCell = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
  z.record(z.string(), z.boolean()),
  // A row's signature, such as a technician's on D8.3, or one drawn on
  // site with its drawing, such as a D11.3 operator's.
  z.strictObject({
    signedBy: z.string(),
    signedAt: z.string(),
    drawing: z.string().optional(),
  }),
  // A drawing cell's two files, such as P4.5b's organ structure.
  drawingValue,
  // A list cell's items, such as P4.1a's options (packages/engine/src/fields/list-cell.ts).
  z
    .array(z.record(z.string(), z.json()))
    .transform((held) => listItems.parse(held)),
])

const rowsSchema = z.array(z.record(z.string(), savedCell))

function rawCell(
  cell: ToolField | Column,
  value: FieldValue | undefined
): RawCell {
  if (cell.type === "boolean") {
    return value === true
  }

  if (cell.type === "checklist") {
    return checklistFlags(value)
  }

  // A drawing's two files are held as one text while the form is open
  // (drawingOfRaw).
  if (cell.type === "drawing") {
    const drawing = drawingOfValue(value)

    return drawing ? JSON.stringify(drawing) : ""
  }

  // A list cell's items are held as one text while the form is open
  // (ListCell).
  if (cell.type === "list") {
    const items = listItems.parse(value)

    return items.length > 0 ? JSON.stringify(items) : ""
  }

  return value === null || value === undefined ? "" : String(value)
}

// A table with fixed rows always holds exactly those rows, in that order.
function startingRows(
  field: TableField,
  value: FieldValue | undefined
): RawRow[] {
  const saved = rowsSchema.safeParse(value).data ?? []
  const labels = field.prefilledRows
  const locked = field.lockedRows ?? []

  // Fixed rows of several columns come first, with their fixed values over
  // whatever was saved, then the rows the person added. A fixed row not saved
  // yet starts each other column on its starting option, such as Active.
  if (field.fixedRows) {
    const fixed = field.fixedRows
    const starts = startingFixedRows(field)

    return [...fixed, ...saved.slice(fixed.length)].map((_, index) => {
      const row = saved[index] ?? {}

      return Object.fromEntries(
        field.columns
          .filter((column) => !readOnlyTypes.includes(column.type))
          .map((column) => {
            const typed = rawCell(column, row[column.key])
            const start = starts[index]?.[column.key]

            return [
              column.key,
              fixed[index]?.[column.key] ??
                (typed === "" && start !== undefined ? start : typed),
            ]
          })
      )
    })
  }

  // Locked rows come first, then whatever the person added. A table that
  // starts on a row opens with one empty row when nothing is saved.
  const blank = saved.length === 0 && Boolean(field.startsWithRow)

  const held =
    labels ??
    (blank
      ? Array.from<undefined>({
          length: z.number().catch(1).parse(field.startsWithRow),
        })
      : [...locked, ...saved.slice(locked.length).map(() => undefined)])

  // An empty starting row starts as an added one would, such as on
  // today's date (newRow).
  const rows = held.map((label, index) => {
    const row = saved[index] ?? (blank && !labels ? newRow(field) : {})

    return Object.fromEntries(
      field.columns
        .filter((column) => !readOnlyTypes.includes(column.type))
        .map((column, position) => [
          column.key,
          label !== undefined && position === 0
            ? label
            : rawCell(column, row[column.key]) ||
              // An empty row to start on has no ID until it is saved.
              (isKept(column) ? waitingId() : rawCell(column, row[column.key])),
        ])
    )
  })

  return rows
}

function startingValue(field: ToolField, value: FieldValue | undefined) {
  if (field.type === "table") {
    return startingRows(field, value)
  }

  if (field.type === "conceptGrid") {
    return conceptGridOf(value)
  }

  if (field.type === "scoreGrid") {
    return scoreGridOf(value)
  }

  if (field.type === "itemGrid") {
    return itemGridOf(value)
  }

  return rawCell(field, value)
}

// A cell left empty is left out, so a draft can be saved half filled.
function toCell(
  cell: Column | ToolField,
  raw: RawCell | undefined
): CellValue | undefined {
  const text = textOf(raw)

  // A row's kept ID goes back with it, or the stand-in of a new row, which the
  // saver turns into its ID (packages/ui/src/lib/kept-rows.ts).
  if ("numbered" in cell && isKept(cell)) {
    return text || undefined
  }

  if (
    readOnlyTypes.includes(cell.type) ||
    cell.inherited ||
    cell.systemFilled ||
    ("numbered" in cell && cell.numbered) ||
    raw === undefined ||
    text === ""
  ) {
    return undefined
  }

  if (cell.type === "drawing") {
    return drawingOfText(text)
  }

  if (cell.type === "list") {
    const items = listItemsOfText(text)

    return items.length === 0 ? undefined : items
  }

  const answers = flagsOf(raw)

  if (answers) {
    return Object.keys(answers).length === 0 ? undefined : answers
  }

  return text !== undefined && numeric.includes(cell.type) ? Number(text) : raw
}

// A table whose rows come from another tool's also sends each row's key,
// such as D3.2's SN, so the server keeps what is typed with its row.
// A row the person added after them (`addRows`), such as D4.7's attendee,
// holds no key and sends its typed system columns too.
function toRows(field: TableField, rows: RawRow[]) {
  const keyedBy = field.rowsFrom?.keyedBy

  return rows.map((row) => {
    const added =
      field.rowsFrom?.addRows === true &&
      keyedBy !== undefined &&
      !textOf(row[keyedBy])

    return Object.fromEntries(
      field.columns.flatMap((column) => {
        const value =
          column.key === keyedBy
            ? textOf(row[column.key]) || undefined
            : (added && column.systemFilled && !column.numbered) ||
                ("loggedBy" in column && column.loggedBy)
              ? toCell({ ...column, systemFilled: false }, row[column.key])
              : column.systemWhen && isSystemCell(column, row)
                ? undefined
                : toCell(column, row[column.key])

        return value === undefined ? [] : [[column.key, value]]
      })
    )
  })
}

// The saved row behind each row on screen while that row is as saved, so
// a row's signature, such as a D8.1 task's sign-off, shows and is given only
// there; a row edited since shows none until it is saved and comes back.
function savedBehind(
  field: TableField,
  live: RawRow[],
  value: FieldValue | undefined
): (TableRow | undefined)[] {
  const signatures = field.columns.flatMap((column) =>
    column.type === "signature" ? [column.key] : []
  )

  if (signatures.length === 0) {
    return []
  }

  const saved = rowsSchema.safeParse(value).data ?? []

  return toRows(field, live).map((row, index) => {
    const held = saved[index]

    return held && sameRow(row, held, signatures) ? held : undefined
  })
}

// The drawing a drawing field's text holds, or nothing while it is empty.
function drawingOfRaw(raw: RawValue | undefined) {
  return drawingOfText(textOf(raw))
}

// What the person has emptied in the form, as null, which `toValues` leaves
// out, so a value worked out from it, such as D11.5's balance from its
// contract value, empties at once rather than when the save returns. A grid with no
// answer left is emptied too.
function emptiedOf(
  tool: ToolDefinition,
  held: Record<
    string,
    RawValue | ConceptGridValue | ScoreGridValue | ItemGridValue
  >,
  typed: FormValues
): FormValues {
  return Object.fromEntries(
    tool.fields
      .filter(
        (field) =>
          !(field.key in typed) &&
          !readOnlyTypes.includes(field.type) &&
          !field.inherited &&
          !field.systemFilled &&
          (held[field.key] === "" || field.type === "itemGrid")
      )
      .map((field) => [field.key, null])
  )
}

// The inputs hold text, so a number is turned back into a number here. An empty
// number is null, not zero. The newer types leave out what is empty.
function toValues(
  tool: ToolDefinition,
  held: Record<
    string,
    RawValue | ConceptGridValue | ScoreGridValue | ItemGridValue
  >
): FormValues {
  const values: FormValues = {}

  for (const field of tool.fields) {
    const raw = held[field.key]

    if (field.type === "table") {
      values[field.key] = toRows(field, Array.isArray(raw) ? raw : [])
    } else if (field.type === "scoreGrid") {
      // Held as the parsed object (managed by ScoreGrid).
      values[field.key] = scoreGridOf(raw)
    } else if (field.type === "itemGrid") {
      // Held as the parsed object (managed by ItemGrid).
      const grid = itemGridToSave(field, itemGridOf(raw))

      if (grid) {
        values[field.key] = grid
      }
    } else if (field.type === "conceptGrid") {
      // Held as the parsed object (managed by ConceptGrid).
      const grid = conceptGridOf(raw)
      values[field.key] = grid
    } else if (field.type === "drawing") {
      // SAFETY: drawing field values are stored as RawValue.
      const drawing = drawingOfRaw(raw as RawValue)

      if (drawing) {
        values[field.key] = drawing
      }
    } else if (Array.isArray(raw)) {
      continue
    } else if (field.inherited || field.systemFilled) {
      // SAFETY: inherited/system fields are scalar RawValue.
      values[field.key] = textOf(raw as RawValue) ?? null
    } else if (field.type === "number") {
      // SAFETY: number field values are scalar RawValue.
      const text = textOf(raw as RawValue)

      values[field.key] =
        text === undefined || text === "" ? null : Number(text)
    } else if (plainTypes.includes(field.type)) {
      // SAFETY: plain field values are scalar RawValue.
      values[field.key] = (raw as RawValue) ?? ""
    } else {
      // SAFETY: checklist field values are scalar RawValue (not row arrays).
      const cell = toCell(field, raw as Exclude<RawValue, RawRow[]>)

      if (cell !== undefined) {
        values[field.key] = cell
      }
    }
  }

  return values
}

// The values the system filled, such as D3.1's Total Project Value, which the
// form holds no input for, so its worked-out cells read them as shown.
function systemOf(tool: ToolDefinition, values: FormValues): FormValues {
  return Object.fromEntries(
    tool.fields.flatMap((field) =>
      field.systemFilled && values[field.key] !== undefined
        ? [[field.key, values[field.key]!]]
        : []
    )
  )
}

// The tables with computed cells, each row with the cells the app itself fills in
// beside them, such as Verb + Noun next to Status on Academy's evoked functions.
function withCellsOf(ofApp: JsonObject, computed: JsonObject): JsonObject {
  return Object.fromEntries(
    Object.entries(computed).map(([table, rows]) => {
      const cells = jsonRows.parse(ofApp[table])

      return [
        table,
        jsonRows.parse(rows).map((row, index) => ({ ...cells[index], ...row })),
      ]
    })
  )
}

// What the server refused, then what the app finds wrong as it is typed, unless
// the same cell already says something.
function withFound(
  refused: ToolFieldError[],
  found: ToolFieldError[]
): ToolFieldError[] {
  const isSaid = ({ field, row, column }: ToolFieldError) =>
    refused.some(
      (error) =>
        error.field === field && error.row === row && error.column === column
    )

  return [...refused, ...found.filter((error) => !isSaid(error))]
}

type IdsShown = ReadonlyMap<
  string,
  { column: string; ids: ReadonlyMap<string, string> }
>

// The ID a pick of a row shows (`storesId`): that of the row it names, also while the row
// waits for its first save. One of a new row that was removed again shows nothing.
const pickShown =
  (shown: IdsShown, given: GivenIds) =>
  (held: string): string | undefined =>
    isWaiting(held)
      ? ([...shown.values()].flatMap(({ ids }) => ids.get(held) ?? [])[0] ??
        given.get(held) ??
        "")
      : undefined

// The other way round, for a pick just made: a new row is held by its stand-in, so the
// pick stays with that row whatever ID its save gives it.
const pickHeld =
  (shown: IdsShown) =>
  (picked: string): string | undefined =>
    [...shown.values()]
      .flatMap(({ ids }) => [...ids])
      .find(([id, as]) => as === picked && isWaiting(id))?.[0]

// A grid's answers under the IDs that are shown of the rows they follow, and back again
// under those the form holds.
const asShown = (
  grid: ItemGridField,
  value: ItemGridValue,
  shown: IdsShown
): ItemGridValue =>
  [...shown].reduce(
    (named, [table, { ids }]) =>
      withFollowedIds(grid, table, named, (id) => ids.get(id)),
    value
  )

const asHeld = (
  grid: ItemGridField,
  value: ItemGridValue,
  shown: IdsShown
): ItemGridValue =>
  [...shown].reduce((named, [table, { ids }]) => {
    const held = new Map([...ids].map(([id, as]) => [as, id]))

    return withFollowedIds(grid, table, named, (id) => held.get(id))
  }, value)

// The tables a grid or a pick of the same record follows, and those grids and picks, with
// the IDs that are shown in place of the stand-ins of new rows.
function withShownIds(
  tool: ToolDefinition,
  typed: FormValues,
  shown: IdsShown,
  given: GivenIds
): JsonObject {
  const picks = ownIdPicksOf(tool.fields)

  const tables = [...shown].map(([table, { column, ids }]) => [
    table,
    jsonRows.parse(typed[table]).map((row) => {
      const id = z.string().catch("").parse(row[column])

      return { ...row, [column]: ids.get(id) ?? id }
    }),
  ])

  const grids = itemGridsOf(tool.fields).flatMap((grid) =>
    typed[grid.key]
      ? [[grid.key, asShown(grid, itemGridOf(typed[grid.key]), shown)]]
      : []
  )

  const named: JsonObject = Object.fromEntries([...tables, ...grids])

  for (const { table } of picks) {
    named[table] = withPickedIds(
      picks,
      table,
      jsonRows.parse(named[table] ?? typed[table]),
      pickShown(shown, given)
    )
  }

  return named
}

const noneGiven: GivenIds = new Map()

export function ToolForm({
  tool,
  values,
  fills: systemFills = {},
  errors: refused = [],
  given = noneGiven,
  onSave,
  onSubmit,
  readOnly = false,
  signable = [],
  onSign,
  signableRows = [],
  onSignRow,
  pending = false,
  inert = false,
  recordId,
  message: said,
  extraActions,
  submits = true,
  heldBack = [],
  conceptOptions,
  idPrefix = "",
}: Props) {
  const idOf = (key: string) => `${idPrefix}${key}`

  // Whether the person may not change the field here.
  const shut = (key: string) => readOnly || heldBack.includes(key)

  const {
    hasLiveValues,
    liveValues,
    problems,
    isUntouched,
    control: ownControl,
    staysOpen,
    undo,
  } = useRecordApp()

  const rowComments = useRowComments()

  const defaultValues: Record<
    string,
    RawValue | ConceptGridValue | ScoreGridValue | ItemGridValue
  > = {}

  for (const field of tool.fields) {
    if (readOnlyTypes.includes(field.type)) {
      continue
    }

    defaultValues[field.key] = startingValue(field, values[field.key])
  }

  const form = useForm<
    Record<string, RawValue | ConceptGridValue | ScoreGridValue | ItemGridValue>
  >({
    defaultValues,
  })

  // Sums the sheet works out as it is typed, such as D1.14's totals or
  // D3.1's Amount Due. Only a tool with sums re-renders on each keystroke.
  useWatch({
    control: form.control,
    disabled: !hasLiveValues(tool.id) && !hasComputedColumns(tool.fields),
  })

  // The answers a field is shown from, such as D2.3's status, so what it
  // says follows them as they change.
  const sources = shownFromSources(tool)

  useWatch({
    control: form.control,
    name: sources,
    disabled: sources.length === 0,
  })

  // The tables a select lists people from, such as D4.3's 2.0 roster for
  // 3.0's engineers, so its options follow them as they are typed.
  const peopleSources = peopleColumnSources(tool.fields)

  const peopleTyped = useWatch({
    control: form.control,
    name: peopleSources,
    disabled: peopleSources.length === 0,
  })

  // A skippable step's switch, such as P4.4a's Not required, so its fields
  // hide and its reason shows as it is turned on.
  useWatch({
    control: form.control,
    name: tool.skippable?.switch ?? "",
    disabled: !tool.skippable,
  })

  // The answer a review's writer sends the work back with on submit, such
  // as D6.9's No, so Submit is named for what it does as it is picked.
  const sendsBackOn = tool.sendsBackTo?.onSubmit
    ? tool.sendsBackTo.field
    : undefined

  const sendBackAnswer = useWatch({
    control: form.control,
    name: sendsBackOn ?? "",
    disabled: !sendsBackOn,
  })

  // The fields a diagram is drawn from, such as P3a.1's operands, so it
  // is drawn again as they are typed.
  const drawnFrom = tool.fields.flatMap((field) =>
    field.type === "diagram" ? fieldsDrawnFrom(field) : []
  )

  useWatch({
    control: form.control,
    name: drawnFrom,
    disabled: drawnFrom.length === 0,
  })

  const inForm = form.getValues()

  const shown = toValues(tool, inForm)

  const typed = { ...shown, ...emptiedOf(tool, inForm, shown) }

  // The highest number each kept column has given, as the page opened and by this
  // screen's saves since, so a new row shows the ID its save will give it.
  const kept = keptColumnsOf(tool.fields)
  const [opened] = useState(values)

  const lastNumber = (table: string) => {
    const column = kept.find((each) => each.table === table)

    return column
      ? Math.max(
          z.number().catch(0).parse(opened[column.keptIn]),
          ...[...given.values()].map((id) => numberOfId(column, id))
        )
      : 0
  }

  // The tables a single pick of this record lists the rows of, such as the materials of
  // the load cases, so its list follows them as they are typed.
  const idPicks = ownIdPicksOf(tool.fields)
  const pickedFrom = idPicks.flatMap(({ of }) => of)

  useWatch({
    control: form.control,
    name: pickedFrom,
    disabled: pickedFrom.length === 0,
  })

  // The IDs shown for the rows a grid or a pick of the same record follows, by the ID or
  // the stand-in each row holds. The app's sums and messages name a new row by them.
  const idsShown = new Map(
    kept
      .filter(
        ({ table }) =>
          pickedFrom.includes(table) ||
          itemGridsOf(tool.fields).some(
            (grid) => itemsFollow(grid, table) || rowsFollow(grid, table)
          )
      )
      .map((column) => {
        const rows = jsonRows.parse(typed[column.table])

        // A save that has just returned gave some their ID, which the form takes a
        // moment later. Shown as another until then, an open list would close.
        const known = rows.map((row) => {
          const id = z.string().catch("").parse(row[column.column])

          return { ...row, [column.column]: given.get(id) ?? id }
        })

        const ids = shownIds(column, known, lastNumber(column.table))

        return [
          column.table,
          {
            column: column.column,
            ids: new Map(
              rows.map((row, index) => [
                z.string().catch("").parse(row[column.column]),
                ids[index]!,
              ])
            ),
          },
        ] as const
      })
  )

  // The rows of a table with its single picks as `idOf` gives them. Any other table
  // keeps the very rows it had.
  const withPicks = (
    table: string,
    rows: RawRow[],
    idOf: Parameters<typeof withPickedIds>[3]
  ): RawRow[] =>
    idPicks.some((pick) => pick.table === table)
      ? withPickedIds(idPicks, table, rows, idOf)
      : rows

  const named = {
    ...values,
    ...typed,
    ...withShownIds(tool, typed, idsShown, given),
  }

  const ofApp = liveValues(tool.id, named) ?? {}

  const live = {
    ...ofApp,
    ...withCellsOf(
      ofApp,
      computedCells(tool.fields, {
        ...values,
        ...typed,
        ...systemOf(tool, values),
      })
    ),
    ...shownFromValues(tool, typed),
  }

  const errors = withFound(refused, problems?.(tool.id, named, tool) ?? [])

  // Every sheet saves by itself: each change is handed on, and the saver waits
  // for typing to stop. Saving never needs the form complete, so a
  // half-written draft is kept.
  const save = useRef(onSave)

  useEffect(() => {
    save.current = onSave
  })

  // What each date and amount that follows another last followed to.
  const lastFollowed = useRef<Record<string, string | undefined>>({})

  const lastAmounts = useRef<Record<string, string | undefined>>({})

  // Each table's rows as they last followed, and what each cell followed to,
  // so a row keeps its own when another is removed (alignApplied).
  const lastRows = useRef<
    Record<string, { rows: RawRow[]; applied: AppliedCells[] }>
  >({})

  const element = useRef<HTMLFormElement>(null)

  const formSteps = useFormSteps({
    isOn: undo !== undefined && !readOnly,
    name: idPrefix,
    form,
    element,
    fields: tool.fields,
    leaves: undo?.leaves,
    idOf,
    follows: {
      read: () => ({
        fields: { ...lastFollowed.current },
        amounts: { ...lastAmounts.current },
        rows: { ...lastRows.current },
      }),
      write: ({ fields, amounts, rows }) => {
        lastFollowed.current = { ...fields }
        lastAmounts.current = { ...amounts }
        lastRows.current = { ...rows }
      },
    },
    save: () => save.current(toValues(tool, form.getValues())),
  })

  const steps = useRef(formSteps)

  useEffect(() => {
    steps.current = formSteps
  })

  // A row added here takes its ID once it is saved, whatever was typed, added or
  // removed meanwhile.
  useEffect(() => {
    const held = form.getValues()

    // What was answered for the row meanwhile, and every pick of it, is found by its ID
    // from now on.
    const named = withOtherIds(keptPartsOf(tool.fields), held, (id) =>
      given.get(id)
    )

    for (const key of Object.keys(named)) {
      if (named[key] !== held[key]) {
        form.setValue(key, named[key]!)
      }
    }

    if (given.size > 0) {
      steps.current.given(given)
    }
  }, [given, form, tool.fields])

  // The fields the [bracketed] names are filled from, such as D2.1's [X]%,
  // so the fixed text follows them as they are typed.
  const fillKeys = fillFields(tool.fills)

  const filledFrom = useWatch({
    control: form.control,
    name: fillKeys,
    disabled: fillKeys.length === 0,
  })

  const fills: Fills = {
    ...systemFills,
    ...fieldFills(tool.fills, (key) => filledFrom?.[fillKeys.indexOf(key)]),
  }

  // A message about the whole field. A message about one cell goes to the cell.
  const messages = new Map(
    errors
      .filter((error) => error.row === undefined || error.column === undefined)
      .map((error) => [error.field, error.message])
  )

  function held(): FormValues {
    return toValues(tool, form.getValues())
  }

  // A pick of a name or code the source no longer holds, such as a D6.5.1
  // Key D variant whose Key A row was removed, is cleared, and the change
  // saved like any other.
  const peopleTypedKey = JSON.stringify(peopleTyped ?? [])

  useEffect(() => {
    if (readOnly || peopleSources.length === 0) {
      return
    }

    const stale = stalePicks(tool.fields, form.getValues())

    if (stale.length === 0) {
      return
    }

    for (const table of new Set(stale.map((each) => each.table))) {
      const rows = form.getValues(table)

      if (!Array.isArray(rows)) {
        continue
      }

      form.setValue(
        table,
        rows.map((row, index) => ({
          ...row,
          ...Object.fromEntries(
            stale
              .filter((each) => each.table === table && each.row === index)
              .map((each) => [each.column, ""])
          ),
        }))
      )
    }

    steps.current.followed()
    save.current(toValues(tool, form.getValues()))
    // The picks are checked only when what they list changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peopleTypedKey])

  // Dates that follow another as it is typed, such as D2.14's start date
  // following the day the payment cleared, each until the person types a
  // date of their own (nextFollowed). What moves is saved like a change.
  const followers = followersOf(tool.fields)

  // Each date it follows, and the duration added to it.
  const followed = useWatch({
    control: form.control,
    name: followers.flatMap((follower) => [
      follower.field,
      ...(follower.plusDurationOf ? [follower.plusDurationOf] : []),
    ]),
    disabled: followers.length === 0,
  })

  const followedKey = JSON.stringify(followed ?? [])

  useEffect(() => {
    if (readOnly || followers.length === 0) {
      return
    }

    let moved = false

    // In order, so a date that follows one that just moved follows on.
    for (const follower of followers) {
      const values = form.getValues()
      const read = (key: string) => z.string().catch("").parse(values[key])

      const step = nextFollowed({
        current: read(follower.key),
        next: followedDate(follower, read),
        applied: lastFollowed.current[follower.key],
      })

      if (step.value !== undefined) {
        form.setValue(follower.key, step.value)
        moved = true
      }

      lastFollowed.current[follower.key] = step.applied
    }

    if (moved) {
      steps.current.followed()
      save.current(toValues(tool, form.getValues()))
    }
    // The dates move only when what they follow changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [followedKey])

  // Table dates that follow a date of the row above, such as D4.8's phase
  // starting the day after the phase before ends, each until the person
  // picks a date of their own. What moves is saved like a change.
  const rowFollowers = rowFollowersOf(tool.fields)
  const followingTables = [...new Set(rowFollowers.map((each) => each.table))]

  // The durations a row's date adds, such as T3.D4.8a's timeline, are
  // watched with the tables.
  const rowDurations = [
    ...new Set(
      rowFollowers.flatMap((each) =>
        "sameRow" in each ? [each.plusDurationOf] : []
      )
    ),
  ]

  // The other tables a row's date follows, such as P2.2's phase plan
  // for its tasks, are watched with them.
  const lookedUpTables = [
    ...new Set(
      rowFollowers.flatMap((each) =>
        "lookup" in each ? [each.lookup.table] : []
      )
    ),
  ]

  const followedRows = useWatch({
    control: form.control,
    name: [...followingTables, ...rowDurations, ...lookedUpTables],
    disabled: followingTables.length === 0,
  })

  const followedRowsKey = JSON.stringify(followedRows ?? [])

  useEffect(() => {
    if (readOnly || followingTables.length === 0) {
      return
    }

    let moved = false

    for (const table of followingTables) {
      const rows = form.getValues(table)

      if (!Array.isArray(rows)) {
        continue
      }

      // SAFETY: a table's value in the form is its rows.
      const held = rows as RawRow[]
      const last = lastRows.current[table]

      const values = form.getValues()
      const read = (key: string) => z.string().catch("").parse(values[key])

      const step = followRows(
        held,
        rowFollowers
          .filter((each) => each.table === table)
          .map((each) => cellFollowerOf(each, read, (key) => values[key])),
        last ? alignApplied(last.rows, held, last.applied) : []
      )

      lastRows.current[table] = { rows: step.rows, applied: step.applied }

      if (step.moved) {
        form.setValue(table, step.rows)
        moved = true
      }
    }

    if (moved) {
      steps.current.followed()
      save.current(toValues(tool, form.getValues()))
    }
    // The dates move only when the rows they follow change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [followedRowsKey])

  // Amounts that follow another as it changes, such as D3.4's VAT following
  // the subtotal at D3.1's tax rate, each until the person types an amount
  // of their own. The amount followed may be one the sheet works out.
  const amountFollowers = amountFollowersOf(tool.fields)
  const heldNow = form.getValues()

  const amountNow = (key: string) =>
    amountOf(
      z
        .json()
        .catch(null)
        .parse(live[key] ?? heldNow[key] ?? values[key])
    )

  const followedAmounts = amountFollowers.map((follower) =>
    followedAmount(follower, amountNow)
  )

  const amountsKey = JSON.stringify(followedAmounts)

  useEffect(() => {
    if (readOnly || amountFollowers.length === 0) {
      return
    }

    let moved = false

    amountFollowers.forEach((follower, index) => {
      const step = nextFollowed({
        current: z.string().catch("").parse(form.getValues(follower.key)),
        next: followedAmounts[index],
        applied: lastAmounts.current[follower.key],
      })

      if (step.value !== undefined) {
        form.setValue(follower.key, step.value)
        moved = true
      }

      lastAmounts.current[follower.key] = step.applied
    })

    if (moved) {
      steps.current.followed()
      save.current(toValues(tool, form.getValues()))
    }
    // The amounts move only when what they follow changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amountsKey])

  useEffect(() => {
    if (readOnly) {
      return
    }

    // Only a change the person makes counts, not the form filling in. Every
    // input, a table's rows and a file among them, changes through its
    // Controller.
    return form.subscribe({
      formState: { values: true },
      callback: ({ type, name }) => {
        if (type === "change") {
          if (name !== undefined) {
            steps.current.changed(name)
          }

          save.current(toValues(tool, form.getValues()))
        }
      },
    })
  }, [readOnly, form, tool])

  // One field's input, wired to the form, with its error under it.
  function input(field: ToolField, inputClassName?: string) {
    const message = messages.get(field.key)
    const errorId = `${idOf(field.key)}-error`

    // What the system fills reads as text, not as a box to type in: the
    // value, or a grey note until the system fills it.
    if (field.systemFilled) {
      const shown =
        liveText.parse(live[field.key]) ??
        textOf(rawCell(field, values[field.key])) ??
        ""

      // A step that must come first, such as sending an invite, is reported
      // against the field it fills.
      return (
        <>
          <output
            id={idOf(field.key)}
            data-empty={shown === ""}
            data-tone={"tones" in field ? field.tones?.[shown] : undefined}
            className={cn(
              "system-value",
              isWarningText(field, shown) && "text-destructive"
            )}
          >
            {shown === "" ? (
              (field.systemNote ?? "-")
            ) : field.type === "fileLink" && fileIdOf(shown) ? (
              // A file uploaded in the ERM, such as D2.11's contract once
              // sent, opens through the record and cannot be removed.
              <FileCell
                id={`${idOf(field.key)}-file`}
                value={shown}
                recordId={recordId}
                readOnly
                onChange={() => undefined}
              />
            ) : field.type === "fileLink" ? (
              // A link the system filled in, such as the copy of an email
              // sent, opens.
              <a
                href={shown}
                target="_blank"
                rel="noreferrer"
                className="underline underline-offset-4"
              >
                Open
              </a>
            ) : field.type === "date" ? (
              shownDay(shown)
            ) : (
              shown
            )}
          </output>
          {message && <FieldError id={errorId}>{message}</FieldError>}
        </>
      )
    }

    // A true/false field is a box with its label beside it.
    const isBox =
      field.type === "boolean" && !field.inherited && !field.systemFilled

    // A field for an uploaded PDF, such as D2.11's final contract, or a PDF
    // or image, such as D3.3's proof of completion, takes an upload, as a
    // file cell in a table does. Any other link is typed.
    if (field.type === "fileLink" && (field.pdfOnly || field.pdfOrImage)) {
      return (
        <Controller
          name={field.key}
          control={form.control}
          render={({ field: control }) => (
            <Field data-invalid={Boolean(message)}>
              <FileCell
                id={idOf(field.key)}
                value={z.string().catch("").parse(control.value)}
                recordId={recordId}
                accept={
                  field.pdfOnly ? "application/pdf" : "application/pdf,image/*"
                }
                readOnly={shut(field.key)}
                invalid={Boolean(message)}
                describedBy={message ? errorId : undefined}
                onChange={control.onChange}
              />
              {message && <FieldError id={errorId}>{message}</FieldError>}
            </Field>
          )}
        />
      )
    }

    return (
      <Controller
        name={field.key}
        control={form.control}
        render={({ field: control }) => (
          <Field data-invalid={Boolean(message)}>
            {ownControl?.({
              field: field.key,
              id: idOf(field.key),
              label: field.label,
              // SAFETY: a field that is no table holds one raw cell.
              value: textOf(control.value as RawCell) ?? "",
              onChange: control.onChange,
              required: field.required,
              invalid: Boolean(message),
              describedBy: message ? errorId : undefined,
            }) ?? (
              <FieldControl
                cell={withNamesHeld(field, values)}
                id={idOf(field.key)}
                value={
                  readOnlyTypes.includes(field.type)
                    ? values[field.key]
                    : Array.isArray(control.value)
                      ? undefined
                      : control.value
                }
                onChange={control.onChange}
                inputClassName={inputClassName}
                disabled={shut(field.key)}
                recordId={recordId}
                required={isBox || !isGroup(field) ? field.required : undefined}
                invalid={Boolean(message)}
                describedBy={message ? errorId : undefined}
                placeholder={
                  "placeholder" in field ? field.placeholder : undefined
                }
              />
            )}
            {field.type === "select" &&
              field.offStart?.start &&
              control.value &&
              control.value !== field.offStart.start && (
                <FieldDescription>{field.offStart.note}</FieldDescription>
              )}
            {message && <FieldError id={errorId}>{message}</FieldError>}
          </Field>
        )}
      />
    )
  }

  // Sign, for a signature this person may give now.
  function signButton(field: ToolField) {
    if (
      field.type !== "signature" ||
      !signable.includes(field.key) ||
      !onSign
    ) {
      return null
    }

    return (
      <ActionButton
        variant="secondary"
        aria-label={`Sign ${field.label}`}
        className="bg-foreground/10 hover:bg-foreground/20"
        disabled={pending}
        onClick={() => onSign(field.key, held())}
      >
        Sign
      </ActionButton>
    )
  }

  function group(field: ToolField) {
    const title = field.required
      ? `${headingOf(field.label)} *`
      : headingOf(field.label)

    const message = messages.get(field.key)

    // A diagram is drawn from what is typed, as it is typed.
    if (field.type === "diagram") {
      return (
        <TableBox key={field.key} title={title}>
          <div className="p-4">
            <DiagramField
              label={field.label}
              drawing={drawingOf(
                tool.fields,
                field,
                field.kind === "chart"
                  ? chartValues(tool.fields, {
                      saved: values,
                      typed,
                      held: inForm,
                      live,
                      lastNumber,
                    })
                  : { ...values, ...typed }
              )}
            />
          </div>
        </TableBox>
      )
    }

    // A score grid draws its own two boxes: the matrix and its summary.
    if (field.type === "scoreGrid") {
      return (
        <Controller
          key={field.key}
          name={field.key}
          control={form.control}
          render={({ field: control }) => (
            <ScoreGrid
              field={field}
              idPrefix={idPrefix}
              title={title}
              // SAFETY: score-grid form values are held as ScoreGridValue.
              value={scoreGridOf(control.value as ScoreGridValue | undefined)}
              readOnly={shut(field.key)}
              messages={errors
                .filter((error) => error.field === field.key)
                .map((error) => error.message)}
              onChange={(next) => control.onChange(next)}
            />
          )}
        />
      )
    }

    // An item grid follows the rows of this record as they are typed, and those of
    // other tools as the page read them.
    if (field.type === "itemGrid") {
      return (
        <Controller
          key={field.key}
          name={field.key}
          control={form.control}
          render={({ field: control }) => (
            <ItemGrid
              field={field}
              idPrefix={idPrefix}
              title={title}
              value={asShown(field, itemGridOf(control.value), idsShown)}
              sources={gridSourcesOf(field, {
                ...named,
                [field.key]: control.value,
              })}
              worked={itemGridWorkedOf(ofApp[workedKeyOf(field)])}
              savedRows={gridSourcesOf(field, values).rows.map(({ id }) => id)}
              readOnly={shut(field.key) || isGridLocked(field, live)}
              errors={errors.filter((error) => error.field === field.key)}
              onChange={(next) =>
                control.onChange(asHeld(field, next, idsShown))
              }
            />
          )}
        />
      )
    }

    if (field.type === "conceptGrid") {
      const options = conceptOptions?.get(field.key)
      const errorId = `${idOf(field.key)}-error`

      return (
        <TableBox key={field.key} title={title}>
          <div className="p-4">
            <Controller
              name={field.key}
              control={form.control}
              render={({ field: control }) => (
                <ConceptGrid
                  field={field}
                  idPrefix={idPrefix}
                  // SAFETY: concept-grid form values are stored as ConceptGridValue.
                  value={conceptGridOf(
                    control.value as ConceptGridValue | undefined
                  )}
                  options={options?.rows ?? []}
                  sourceRecordId={options?.sourceRecordId ?? null}
                  recordId={recordId}
                  readOnly={shut(field.key)}
                  invalid={Boolean(message)}
                  describedBy={message ? errorId : undefined}
                  onChange={(next) => control.onChange(next)}
                />
              )}
            />
          </div>
          {message && (
            <p id={errorId} className="px-4 pb-3 text-sm text-destructive">
              {message}
            </p>
          )}
        </TableBox>
      )
    }

    // A drawing is one canvas, shown as its picture, opened full screen to
    // draw on, or only to view once it cannot be changed here.
    if (field.type === "drawing") {
      const errorId = `${idOf(field.key)}-error`

      return (
        <TableBox key={field.key} title={title}>
          <div className="p-4">
            <Controller
              name={field.key}
              control={form.control}
              render={({ field: control }) => (
                <DrawingField
                  id={idOf(field.key)}
                  label={field.label}
                  // SAFETY: drawing field values are stored as RawValue.
                  value={drawingOfRaw(control.value as RawValue)}
                  recordId={recordId}
                  readOnly={shut(field.key)}
                  invalid={Boolean(message)}
                  describedBy={message ? errorId : undefined}
                  onChange={(drawing) =>
                    control.onChange(drawing ? JSON.stringify(drawing) : "")
                  }
                />
              )}
            />
          </div>
          {message && (
            <p id={errorId} className="px-4 pb-3 text-sm text-destructive">
              {message}
            </p>
          )}
        </TableBox>
      )
    }

    // Rows the app works out as the others are typed, with its note under them.
    if (field.type === "table" && field.workedOut) {
      const note = liveText.parse(live[field.workedOut.noteFrom ?? ""])

      return (
        <TableBox key={field.key} title={title}>
          {/* The last column, what it comes to, stays in view. */}
          <DataTable
            label={field.label}
            columns={field.columns.map((column) => column.label)}
            widths={widthsOf(field.columns.map(workedKind))}
            keepsLast
          >
            {liveRow.parse(live[field.key]).map((row, index) => (
              <DataRow key={index}>
                {field.columns.map((column) => (
                  <DataCell key={column.key} label={column.label}>
                    <WorkedCell
                      column={column}
                      text={liveText.parse(row[column.key]) || "-"}
                    />
                  </DataCell>
                ))}
              </DataRow>
            ))}
          </DataTable>
          <output className="block px-4 text-sm">
            {note && <span className="block py-3">{note}</span>}
          </output>
        </TableBox>
      )
    }

    if (field.type === "table") {
      // A PDF preview or a canvas's View in a row opens on a locked record
      // too, and a row's Sign on a record its signer only reads, so such a
      // table disables its own inputs instead. A list column may hold a
      // drawing, such as P4.1a's option pictures. The comment button of a row
      // works for someone who only reads the sheet, such as the supervisor.
      const staysUsable =
        rowComments?.takes(field.key) ||
        field.columns.some(({ key }) =>
          liveRow.parse(values[field.key] ?? []).some((row) =>
            // SAFETY: a table's rows hold what a raw cell holds.
            staysOpen?.(field.key, key, row as RawRow)
          )
        ) ||
        field.columns.some(
          (column) =>
            column.type === "pdfPreview" ||
            // A fixed row's preview in place of the input, such as D10.3's
            // brief, opens on a record the reader can't change.
            column.rowPreviews?.some(Boolean) ||
            column.type === "drawing" ||
            column.type === "signature" ||
            (column.type === "fileLink" && column.picture) ||
            (column.type === "select" && Array.isArray(column.optionsFrom)) ||
            (column.type === "list" &&
              column.fields.some((part) => part.type === "drawing"))
        )

      const cellErrors = errors.filter(
        (error) =>
          error.field === field.key &&
          error.row !== undefined &&
          error.column !== undefined
      )

      return (
        <TableBox key={field.key} title={title}>
          <fieldset
            disabled={shut(field.key) && !staysUsable}
            data-field={field.key}
            data-final={shut(field.key)}
            className="min-w-0 border-0 p-0"
          >
            <Controller
              name={field.key}
              control={form.control}
              render={({ field: control }) =>
                field.layout === "stacked" ? (
                  <RowBlocks
                    field={field}
                    idPrefix={idPrefix}
                    rows={Array.isArray(control.value) ? control.value : []}
                    onChange={control.onChange}
                    recordId={recordId}
                    disabled={shut(field.key)}
                    errors={cellErrors}
                  />
                ) : (
                  <TableEditor
                    field={withOwnRows(
                      withColumnPeople(field, typed),
                      typed,
                      named
                    )}
                    idPrefix={idPrefix}
                    lastNumber={lastNumber(field.key)}
                    rows={withPicks(
                      field.key,
                      Array.isArray(control.value) ? control.value : [],
                      pickShown(idsShown, given)
                    )}
                    // SAFETY: the live sums are numbers and text, which a raw
                    // cell holds.
                    computed={liveRow.parse(live[field.key] ?? []) as RawRow[]}
                    onChange={(rows) =>
                      control.onChange(
                        withPicks(field.key, rows, pickHeld(idsShown))
                      )
                    }
                    fills={fills}
                    recordId={recordId}
                    disabled={shut(field.key)}
                    saved={savedBehind(
                      field,
                      Array.isArray(control.value) ? control.value : [],
                      values[field.key]
                    )}
                    signable={signableRows.filter(
                      (cell) => cell.field === field.key
                    )}
                    onSign={
                      onSignRow &&
                      ((row, column) =>
                        onSignRow({ field: field.key, row, column }))
                    }
                    pending={pending}
                    errors={cellErrors}
                    locked={lockedColumnsOf(field, live)}
                    quiet={isUntouched?.(tool.id, typed, tool) ?? false}
                  />
                )
              }
            />
          </fieldset>
          {message && (
            <p
              id={`${idOf(field.key)}-error`}
              className={cn(
                "px-4 pb-3 text-sm text-destructive",
                // Under Add row it needs no line. Under a row it closes the table.
                (shut(field.key) ||
                  field.readOnly ||
                  field.onlyFixedRows ||
                  field.keptRows?.only) &&
                  "border-t border-foreground/20 pt-3"
              )}
            >
              {message}
            </p>
          )}
        </TableBox>
      )
    }

    return (
      <TableBox key={field.key} title={title}>
        <fieldset
          disabled={shut(field.key) && field.type !== "signature"}
          data-field={field.key}
          data-final={shut(field.key)}
          className="min-w-0 border-0 p-0"
        >
          <FieldSet className="gap-3 p-4">
            <FieldLegend className="sr-only">{title}</FieldLegend>
            {input(field)}
            {signButton(field)}
          </FieldSet>
        </fieldset>
      </TableBox>
    )
  }

  // A section whose fields each name their `inRow`: one row per `row`, the
  // row's label first, then each field under its `column` heading, such as
  // P1.1's approvals. Narrow, each row stacks with its own labels.
  function rowGrid(fields: ToolField[], heading: string) {
    const columns = [
      ...new Set(fields.map((field) => field.inRow?.column ?? "")),
    ]

    const labels = [...new Set(fields.map((field) => field.inRow?.row ?? ""))]

    const widths = widthsOf([
      "standard",
      ...columns.map((column) => gridKind(fields, column)),
    ])

    const required = (column: string) =>
      fields.some((field) => field.inRow?.column === column && field.required)

    return (
      <TableBox title={heading}>
        <DataTable
          label={heading}
          columns={[
            "Role",
            ...columns.map((column) =>
              required(column) ? `${column} *` : column
            ),
          ]}
          widths={widths}
        >
          {labels.map((label) => (
            <DataRow key={label}>
              <DataCell label="Role">
                <span className="text-sm">{label}</span>
              </DataCell>
              {columns.map((column) => {
                const field = fields.find(
                  (each) =>
                    each.inRow?.row === label && each.inRow.column === column
                )

                return (
                  <DataCell
                    key={column}
                    label={field?.required ? `${column} *` : column}
                  >
                    {field && (
                      <fieldset
                        disabled={
                          shut(field.key) &&
                          !actsWhenLocked.includes(field.type)
                        }
                        data-field={field.key}
                        data-final={shut(field.key)}
                        className="min-w-0 border-0 p-0"
                      >
                        <FieldLabel
                          htmlFor={idOf(field.key)}
                          className="sr-only"
                        >
                          {field.label}
                        </FieldLabel>
                        {field.type === "signature" ? (
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            {input(field)}
                            {signButton(field)}
                          </div>
                        ) : (
                          input(field)
                        )}
                      </fieldset>
                    )}
                  </DataCell>
                )
              })}
            </DataRow>
          ))}
        </DataTable>
      </TableBox>
    )
  }

  function rows(fields: ToolField[], first: boolean, title?: string) {
    const only = fields.length === 1 ? fields[0] : undefined

    // A box of one long text with no section of its own, such as Review
    // Comments, is titled with its label.
    const heading = headingOf(
      title ??
        (only?.type === "longText"
          ? only.label
          : first
            ? "Details"
            : "More details")
    )

    if (fields.every((field) => field.inRow)) {
      return rowGrid(fields, heading)
    }

    // A box that holds one long text, such as an email or Review Comments,
    // is the text alone, across the whole box. Empty and not this person's
    // to write, it says so.
    if (only?.type === "longText") {
      // What the app fills in counts too, before it is saved.
      const empty =
        shut(only.key) &&
        !(liveText.parse(live[only.key]) ?? textOf(values[only.key]))?.trim()

      return (
        <TableBox title={only.required ? `${heading} *` : heading}>
          {empty ? (
            <p className="fixed-cell p-4 text-sm">
              {only.label.trim().endsWith("?")
                ? "Not answered yet"
                : `No ${only.label.toLowerCase()} yet`}
            </p>
          ) : (
            <fieldset
              disabled={shut(only.key)}
              data-final={shut(only.key)}
              className="min-w-0 border-0 p-4"
            >
              <FieldLabel htmlFor={idOf(only.key)} className="sr-only">
                {only.label}
              </FieldLabel>
              {input(only, title ? "min-h-80" : undefined)}
            </fieldset>
          )}
        </TableBox>
      )
    }

    // Reference documents: a list of names, each opening its PDF.
    if (fields.every((field) => field.type === "pdfPreview")) {
      return (
        <TableBox title={heading}>
          <ul className="flex flex-col gap-1 p-2">
            {fields.map((field) => (
              <li key={field.key}>
                <PdfPreviewField field={field} id={idOf(field.key)} asName />
              </li>
            ))}
          </ul>
        </TableBox>
      )
    }

    // Single fields: each its label over its answer, two to a line once the
    // form is wide enough; a long text, a document or a signature takes the
    // whole line.
    return (
      <TableBox title={heading}>
        <div
          data-slot="form-fields"
          className="grid gap-x-6 gap-y-5 p-4 @3xl:grid-cols-2"
        >
          {fields.map((field) =>
            field.type === "instruction" ? (
              <p
                key={field.key}
                className="text-sm text-muted-foreground @3xl:col-span-2"
              >
                {field.content}
              </p>
            ) : (
              // A PDF preview opens, and a signature is given, on a locked
              // record too.
              <fieldset
                key={field.key}
                disabled={
                  shut(field.key) && !actsWhenLocked.includes(field.type)
                }
                data-field={field.key}
                data-final={shut(field.key)}
                data-wide={wholeLine.includes(field.type)}
                className={cn(
                  "flex min-w-0 flex-col gap-2 border-0 p-0",
                  wholeLine.includes(field.type) && "@3xl:col-span-2"
                )}
              >
                {/* One span, so a long label wraps with its asterisk at
                    the end of the text. */}
                <FieldLabel htmlFor={idOf(field.key)} className="text-sm">
                  <span>
                    {field.label}
                    {field.required && <span aria-hidden>{"\u00a0*"}</span>}
                  </span>
                </FieldLabel>
                {field.type === "signature" ? (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    {input(field)}
                    {signButton(field)}
                  </div>
                ) : (
                  input(field)
                )}
              </fieldset>
            )
          )}
        </div>
      </TableBox>
    )
  }

  // A key printed only in the PDF (`pdfOnly`) is left off the screen.
  const sections = sectionsOf(
    shownFields(tool, typed).filter(
      (field) => !(field.type === "instruction" && field.pdfOnly)
    )
  )

  function drawn(section: Section) {
    const index = sections.indexOf(section)

    return section.kind === "group" ? (
      group(section.field)
    ) : section.kind === "pair" ? (
      <div
        key={section.fields[0].key}
        className="grid items-start gap-8 @4xl:grid-cols-2"
      >
        {group(section.fields[0])}
        {group(section.fields[1])}
      </div>
    ) : (
      <div key={section.fields[0].key}>
        {rows(
          section.fields,
          sections.findIndex((each) => each.kind === "rows") === index,
          section.title
        )}
      </div>
    )
  }

  return (
    <form
      ref={element}
      noValidate
      inert={inert}
      onInputCapture={formSteps.onInputCapture}
      className="@container flex flex-col gap-8"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit(held())
      }}
    >
      {partsOf(tool, sections).map((block, blockIndex) =>
        block.part ? (
          <section
            key={block.part.key}
            aria-labelledby={idOf(`part-${block.part.key}`)}
            className="flex flex-col gap-8"
          >
            <h2
              id={idOf(`part-${block.part.key}`)}
              className="border-b border-foreground/20 pb-2 text-lg font-medium"
            >
              {headingOf(block.part.title)}
            </h2>
            {block.sections.map(drawn)}
          </section>
        ) : (
          <Fragment key={`unparted-${blockIndex}`}>
            {block.sections.map(drawn)}
          </Fragment>
        )
      )}
      {((!readOnly && submits) || extraActions || said) && (
        <SheetActions message={said}>
          {!readOnly && submits && (
            <ActionButton type="submit" disabled={pending}>
              {tool.locksOnSubmit ||
              (sendsBackOn !== undefined &&
                sendsBackOnSubmit(tool, { [sendsBackOn]: sendBackAnswer }))
                ? "Submit"
                : // Nobody approves a tool its rows' signatures lock, such
                  // as D8.3: submitting asks each person a row names.
                  tool.locksWhenRowsSigned
                  ? "Submit for signatures"
                  : "Submit for approval"}
            </ActionButton>
          )}
          {extraActions}
        </SheetActions>
      )}
    </form>
  )
}
