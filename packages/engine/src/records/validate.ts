import { shownFields } from "../fields/skippable"
import { z } from "zod"

import { EngineError } from "../errors/engine-error"

import type { JsonObject } from "../db/schema"
import { drawingValue, emptyDrawing } from "../fields/drawing-value"
import { fileIdOf } from "../fields/file-reference"
import { rowNumber } from "../fields/fixed-rows"
import { isKept } from "../fields/kept-ids"
import { NOT_AN_OPTION, tooFewRows } from "../fields/own-rows"
import { isUsed } from "../fields/used-cells"
import { listItems, unmetListCell, type ListColumn } from "../fields/list-cell"
import { conceptGridOf, conceptNameAt } from "../fields/concept-grid"
import { groupTitle, scoreGridOf } from "../fields/score-grid"
import { picksOf } from "../fields/multi-pick"
import { namesIn } from "../fields/people-columns"
import {
  goneRowPicks,
  rowOptionsAt,
  rowPickOptions,
} from "../fields/row-options"
import { rowPreviewsOf } from "../fields/pdf-preview"
import {
  numericTypes,
  type Column,
  type Field,
  type ItemGridField,
  type ScoreGridField,
  type TableField,
  type ToolDefinition,
} from "../tools/define-tool"
import { tools } from "../tools/registry"

// `row` (counted from 0) and `column` are set when the problem is in one cell
// of a table field.
export type FieldError = {
  field: string
  message: string
  row?: number
  column?: string
}

export type Validation =
  { ok: true; payload: JsonObject } | { ok: false; errors: FieldError[] }

export class UnknownToolError extends EngineError {
  constructor(message: string) {
    super("NOT_FOUND", message)
  }
}

export class ValidationError extends EngineError {
  readonly errors: FieldError[]

  constructor(errors: FieldError[]) {
    super(
      "INVALID_INPUT",
      errors
        .map((error) =>
          [
            error.field,
            error.row === undefined ? undefined : `row ${error.row + 1}`,
            error.column,
          ]
            .filter((part) => part !== undefined)
            .join(", ")
            .concat(`: ${error.message}`)
        )
        .join("; ")
    )
    this.errors = errors
  }
}

const systemOnly = "Filled in by the system, so it cannot be written"

const readOnly = "Read-only, so it cannot be written"

// Said of an ID of a column that keeps them (`keptIn`) which a save changes,
// repeats or invents (records/kept-ids.ts).
export const WRONG_ID = "The app gives these IDs. Reload the page."

const systemSets = "Set by the system, so it cannot be chosen"

const percentage = "Must be a percentage from 0 to 100"

function cellSchema(cell: Field | Column): z.ZodType {
  // Initials the server set as the row was first saved, sent back with it
  // so they stay with their row (records/logged-by.ts).
  if ("loggedBy" in cell && cell.loggedBy) {
    return z.string({ error: "Must be text" }).max(4)
  }

  // A row's kept ID is sent back as it was given.
  if ("numbered" in cell && isKept(cell)) {
    return z.string({ error: WRONG_ID })
  }

  if (
    cell.inherited ||
    cell.systemFilled ||
    ("numbered" in cell && cell.numbered)
  ) {
    return z.never({ error: systemOnly })
  }

  switch (cell.type) {
    case "text":
    case "longText":
      return z.string({ error: "Must be text" })
    case "number":
      return "positive" in cell && cell.positive
        ? z
            .number({ error: "Must be a number" })
            .gt(0, { error: "Must be more than 0" })
        : z.number({ error: "Must be a number" })
    case "currency":
      return z.number({ error: "Must be an amount" })
    case "percentage":
      return z
        .number({ error: percentage })
        .min(0, { error: percentage })
        .max(100, { error: percentage })
    case "date":
      return "notFuture" in cell && cell.notFuture
        ? z.iso
            .date({ error: "Must be a date (YYYY-MM-DD)" })
            .refine((value) => value <= new Date().toISOString().slice(0, 10), {
              message: "The date can't be in the future",
            })
        : z.iso.date({ error: "Must be a date (YYYY-MM-DD)" })
    case "time":
      return z.iso.time({ precision: -1, error: "Must be a time (HH:MM)" })
    case "email":
      return z.email({ error: "Must be an email address" })
    case "fileLink":
      return z.union(
        [
          z.url({ protocol: /^https?$/ }),
          z.string().refine((reference) => fileIdOf(reference) !== undefined),
        ],
        { error: "Must be a web link (https://...)" }
      )
    case "boolean":
      return z.boolean({ error: "Must be yes or no" })
    case "select":
      return selectSchema(cell)
    case "checklist":
      return z.strictObject(
        Object.fromEntries(
          cell.items.map((item) => [
            item,
            z.boolean({ error: "Must be yes or no" }).optional(),
          ])
        ),
        { error: "Must be a checklist" }
      )
    case "signature":
      return z.never({ error: systemOnly })
    case "instruction":
    case "staticList":
    case "pdfPreview":
    case "diagram":
      return z.never({ error: readOnly })
    case "drawing":
      return z.union([z.null(), drawingValue], { error: "Must be a drawing" })
    case "table":
      return tableSchema(cell)
    case "list":
      return listSchema(cell)
    case "conceptGrid":
      return conceptGridSchema()
    case "scoreGrid":
      return scoreGridSchema(cell)
    case "itemGrid":
      return itemGridSchema(cell)
  }
}

// An item grid's answers: a number in its range, a pick as it was offered, and the
// cells of the rows. Which items and rows there are is asked at submit
// (records/item-grids.ts), as they may be another tool's.
function itemGridSchema(field: ItemGridField): z.ZodType {
  const cells = z.strictObject(
    Object.fromEntries(
      field.cells.flatMap((cell): [string, z.ZodType][] => {
        if (cell.type === "worked") {
          return []
        }

        if (cell.type === "pick") {
          return [
            [
              cell.key,
              z
                .strictObject({ letter: z.string().min(1), text: z.string() })
                .optional(),
            ],
          ]
        }

        const { label, min, max, decimals } = cell
        const error = `${label} must be a number from ${min} to ${max}`

        return [
          [
            cell.key,
            z
              .number({ error })
              .min(min, { error })
              .max(max, { error })
              .refine((held) => Number(held.toFixed(decimals)) === held, {
                error: `${label} takes at most ${decimals} decimal${decimals === 1 ? "" : "s"}`,
              })
              .optional(),
          ],
        ]
      })
    )
  )

  const own = z.strictObject(
    Object.fromEntries(
      [...field.before, ...field.after].map(({ key, type }) => [
        key,
        (type === "percentage"
          ? z
              .number({ error: percentage })
              .min(0, { error: percentage })
              .max(100, { error: percentage })
          : z.string({ error: "Must be text" })
        ).optional(),
      ])
    )
  )

  return z.strictObject(
    {
      ...("added" in field.rows && {
        rows: z
          .array(z.string().min(1).max(64))
          .refine((ids) => new Set(ids).size === ids.length, {
            error: "Two rows cannot have the same ID",
          })
          .optional(),
      }),
      own: z.record(z.string(), own).optional(),
      cells: z.record(z.string(), z.record(z.string(), cells)).optional(),
    },
    { error: "Must be a grid" }
  )
}

// A score grid's groups: each score a number in its bounds, or null while
// it is not typed, and a decision of the field's options. Anything worked
// out, such as the Believe values, is never written.
function scoreGridSchema(field: ScoreGridField) {
  const scores = z.strictObject(
    Object.fromEntries(
      field.scores.map((each) => {
        const bounds = `${each.label} must be a number from ${each.min} to ${each.max}`

        return [
          each.key,
          z
            .number({ error: bounds })
            .min(each.min, { error: bounds })
            .max(each.max, { error: bounds })
            .refine(
              (score) =>
                Number.isInteger(
                  Number((score * 10 ** each.decimals).toFixed(6))
                ),
              {
                error: `${each.label} takes at most ${each.decimals} decimal places`,
              }
            )
            .nullable()
            .optional(),
        ]
      })
    ),
    { error: `Each ${field.groupName} holds only its scores` }
  )

  const decision = field.summary.decision

  return z.strictObject(
    {
      groups: z.array(
        z.strictObject({
          source: z.boolean().optional(),
          scores: z.array(scores).max(field.rows.length, {
            error: `Holds only the ${field.rows.length} criteria`,
          }),
          decision: z
            .union([z.literal(""), z.enum(decision.options)], {
              error: `${decision.label} must be one of: ${decision.options.join(", ")}`,
            })
            .optional(),
          remarks: z.string({ error: "Must be text" }).optional(),
        })
      ),
    },
    { error: `Must be a ${field.groupName} grid` }
  )
}

// What a score grid still needs at submit: every score of every criterion
// in every group, a decision and remarks for each group, and exactly one
// group holding the decision's `exactlyOne`. Each refusal names the group
// and, for scores, the criteria by number.
function unmetScoreGrid(
  field: ScoreGridField,
  value: JsonObject[string]
): FieldError[] {
  const grid = scoreGridOf(value)
  const errors: FieldError[] = []
  const at = (message: string) => ({ field: field.key, message })

  if (grid.groups.length === 0) {
    return field.required ? [at(`Add at least one ${field.groupName}`)] : []
  }

  const labels = field.scores.map((each) => each.label).join(" and ")
  const decision = field.summary.decision

  grid.groups.forEach((group, index) => {
    const title = groupTitle(field, grid, index)

    const unscored = field.rows.flatMap((_, row) => {
      const scores = group.scores[row] ?? {}

      return field.scores.some(
        (each) => scores[each.key] === null || scores[each.key] === undefined
      )
        ? [row + 1]
        : []
    })

    if (unscored.length > 0) {
      errors.push(
        at(`${title}: score ${labels} for criteria ${unscored.join(", ")}`)
      )
    }

    if (!group.decision) {
      errors.push(at(`${title}: choose a ${decision.label}`))
    }

    if (!group.remarks?.trim()) {
      errors.push(at(`${title}: write the ${field.summary.remarks.label}`))
    }
  })

  const chosen = grid.groups.filter(
    (group) => group.decision === decision.exactlyOne
  ).length

  if (chosen !== 1) {
    errors.push(
      at(`Mark exactly one ${field.groupName} ${decision.exactlyOne}`)
    )
  }

  return errors
}

function conceptGridSchema() {
  const picture = drawingValue.optional()

  const copiedFrom = z
    .object({ pick: z.string(), scene: z.string(), image: z.string() })
    .optional()

  return z.object(
    {
      rows: z
        .array(z.object({ name: z.string().catch("") }))
        .catch([])
        .optional(),
      concepts: z
        .array(
          z.object({
            cells: z.array(
              z.object({
                pick: z.string().optional(),
                picture,
                copiedFrom,
              })
            ),
          })
        )
        .catch([]),
      remarks: z.array(z.string().catch("")).catch([]).optional(),
    },
    { error: "Must be a concept grid" }
  )
}

// A grid row as named to the writer: "3 · Start Machine", or "function 3"
// when the row has no name.
function rowLabelOf(name: string | undefined, rowIndex: number) {
  const trimmed = name?.trim() ?? ""

  return trimmed === ""
    ? `function ${rowIndex + 1}`
    : `${rowIndex + 1} · ${trimmed}`
}

function unmetConceptGrid(
  field: { key: string; required?: boolean; conceptName: string },
  value: JsonObject[string]
): FieldError[] {
  const grid = conceptGridOf(value)

  if (field.required && grid.concepts.length === 0) {
    return [
      { field: field.key, message: `Add at least one ${field.conceptName}` },
    ]
  }

  const errors: FieldError[] = []

  grid.concepts.forEach((concept, conceptIndex) => {
    const label = conceptNameAt(field.conceptName, conceptIndex)

    concept.cells.forEach((cell, rowIndex) => {
      if (!cell.pick || cell.pick.trim() === "") {
        errors.push({
          field: field.key,
          message: `${label}, ${rowLabelOf(grid.rows[rowIndex]?.name, rowIndex)}: pick a principle or organ`,
        })
      }
    })
  })

  return errors
}

// A list cell's items, each holding only its own parts: a text, or a
// drawing's two files.
function listSchema(cell: ListColumn) {
  return z.array(
    z.strictObject(
      Object.fromEntries(
        cell.fields.map((part) => [
          part.key,
          part.type === "drawing"
            ? drawingValue.optional()
            : z.string({ error: "Must be text" }).optional(),
        ])
      ),
      { error: `Must be a ${cell.itemName}` }
    ),
    { error: `Must be a list of ${cell.itemName}s` }
  )
}

// A system option is a valid value, but only the system may set it, so the
// form is refused it.
function selectSchema(cell: Extract<Field | Column, { type: "select" }>) {
  // Options read from another tool's table change from project to project,
  // so a save takes any of them; submitting checks the pick against the
  // project's rows (records/options-from.ts).
  if ("optionsFrom" in cell && cell.optionsFrom) {
    return z.string({ error: "Must be text" })
  }

  // A pick of another row by its kept ID stays when that row is removed, so a
  // save takes it; submitting checks it against the rows (goneRowPicks).
  if ("optionsFromKeptRows" in cell && cell.optionsFromKeptRows) {
    return z.string({ error: "Must be text" })
  }

  // Approved work changes too, so a save takes any pick; the app checks it at submit.
  if (cell.optionsFromWork) {
    return z.string({ error: "Must be text" })
  }

  // People's names change, so a select of people takes any name, or one of
  // its own options.
  const system = cell.systemOptions ?? []

  // A select of the table's other rows takes one of its own options or a
  // row by its place; the table checks the place (tableSchema).
  if ("optionsFromRows" in cell && cell.optionsFromRows) {
    const { prefix } = cell.optionsFromRows

    return z
      .string({ error: "Must be text" })
      .refine(
        (value) =>
          cell.options.includes(value) ||
          (value.startsWith(prefix) &&
            /^[1-9]\d*$/.test(value.slice(prefix.length))),
        {
          error: `Must be one of: ${[...cell.options, `${prefix}1`].join(", ")}, …`,
        }
      )
  }

  if (cell.optionsFromPeople) {
    return z
      .string({ error: "Must be text" })
      .min(1, { error: "Pick one" })
      .refine((value) => !system.includes(value), { error: systemSets })
  }

  const choosable = cell.options.filter((option) => !system.includes(option))

  // A cell of several picks holds them as one text, each one of the options.
  if ("multiple" in cell && cell.multiple) {
    return z
      .string({ error: "Must be text" })
      .refine(
        (value) => picksOf(value).every((pick) => choosable.includes(pick)),
        { error: `Must be some of: ${choosable.join(", ")}` }
      )
  }

  return z
    .enum(cell.options, { error: `Must be one of: ${choosable.join(", ")}` })
    .refine((value) => !system.includes(value), { error: systemSets })
}

function tableSchema(table: TableField) {
  // A table whose rows come from another tool's names each row by its key,
  // such as D3.2's SN, which the form sends back as it was shown.
  const keyedBy = table.rowsFrom?.keyedBy

  // A row the person adds after them (`addRows`), such as D4.7's attendee
  // beyond D4.3's roster, has its system columns typed too. The server keeps
  // them only in such a row (records/read-only.ts).
  const typedTooInAdded = (column: Column) =>
    table.rowsFrom?.addRows === true &&
    column.systemFilled === true &&
    !column.numbered

  // A select whose fixed rows hold an option only the app sets, such as
  // Academy's P2.8 "On approval": the value is right in that row and refused
  // in any other, so each row is checked on its own below.
  const checkedByRow = new Map(
    table.columns.flatMap((column) => {
      const schema = cellSchema(column)

      return column.type === "select" &&
        table.fixedRows?.some(
          (cells) =>
            cells[column.key] !== undefined &&
            !schema.safeParse(cells[column.key]).success
        )
        ? [[column.key, schema] as const]
        : []
    })
  )

  const row = z.strictObject(
    Object.fromEntries(
      table.columns.map((column) => [
        column.key,
        checkedByRow.has(column.key)
          ? z.json().optional()
          : column.key === keyedBy
            ? z.string({ error: "Must be text" }).optional()
            : typedTooInAdded(column)
              ? cellSchema({ ...column, systemFilled: false }).optional()
              : cellSchema(column).optional(),
      ])
    ),
    { error: "Must be a row of cells" }
  )

  return z
    .array(row, { error: "Must be a list of rows" })
    .superRefine((rows, context) => {
      const fixed = table.fixedRows ?? []

      for (const [key, schema] of checkedByRow) {
        rows.forEach((cells, index) => {
          if (cells[key] === undefined || fixed[index]?.[key] !== undefined) {
            return
          }

          for (const issue of schema.safeParse(cells[key]).error?.issues ??
            []) {
            context.addIssue({
              code: "custom",
              path: [index, key],
              message: issue.message,
            })
          }
        })
      }

      if (rows.length < fixed.length) {
        context.addIssue({
          code: "custom",
          message: `Must keep its ${fixed.length} fixed rows`,
        })

        return
      }

      // A row's PDF preview is shown, never written, so a row never holds it.
      const shownOnly = new Set(
        table.columns
          .filter((column) => column.type === "pdfPreview")
          .map((column) => column.key)
      )

      if (
        (table.pickOne || table.onlyFixedRows) &&
        rows.length !== fixed.length
      ) {
        context.addIssue({
          code: "custom",
          message: `Must hold only its ${fixed.length} fixed rows`,
        })

        return
      }

      // A fixed amount, such as a fee of "0", is saved as a number.
      const numeric = new Set(
        table.columns
          .filter((column) => numericTypes.includes(column.type))
          .map((column) => column.key)
      )

      fixed.forEach((cells, index) => {
        for (const [key, text] of Object.entries(cells)) {
          const value = numeric.has(key) ? Number(text) : text

          if (!shownOnly.has(key) && rows[index]![key] !== value) {
            context.addIssue({
              code: "custom",
              path: [index, key],
              message: "A fixed row cannot be changed",
            })
          }
        }
      })

      // A pick of another row names one the table holds, never its own.
      for (const column of table.columns) {
        rows.forEach((row, index) => {
          const options = rowPickOptions(column, index, rows.length)
          const value = z.string().catch("").parse(row[column.key])

          if (options && value !== "" && !options.includes(value)) {
            context.addIssue({
              code: "custom",
              path: [index, column.key],
              message: `Must be one of: ${options.join(", ")}`,
            })
          }
        })
      }

      const labels = table.prefilledRows ?? table.lockedRows

      if (!labels) {
        return
      }

      if (table.lockedRows && rows.length < labels.length) {
        context.addIssue({
          code: "custom",
          message: `Must keep its ${labels.length} locked rows: ${labels.join(", ")}`,
        })

        return
      }

      if (table.prefilledRows && rows.length !== labels.length) {
        context.addIssue({
          code: "custom",
          message: `Must keep its ${labels.length} fixed rows: ${labels.join(", ")}`,
        })

        return
      }

      const first = table.columns[0]!.key

      labels.forEach((label, index) => {
        const entry = rows[index]!

        if (entry[first] !== label) {
          context.addIssue({
            code: "custom",
            path: [index, first],
            message: `Must stay "${label}"`,
          })
        }
      })
    })
}

// Every field is optional here. Whether a required field is filled is checked
// separately, and only at submit.
function buildPayloadSchema(fields: Field[]) {
  return z.strictObject(
    Object.fromEntries(
      fields.map((field) => [field.key, cellSchema(field).optional()])
    )
  )
}

const payloadSchemas = new WeakMap<
  Field[],
  ReturnType<typeof buildPayloadSchema>
>()

// Building a tool's schema takes longer than checking a payload with it, and
// submitting a phase checks every screen. A definition never changes once it is
// registered, so its schema is built once.
function payloadSchema(fields: Field[]) {
  const built = payloadSchemas.get(fields) ?? buildPayloadSchema(fields)

  payloadSchemas.set(fields, built)

  return built
}

// Turns one problem Zod found into the errors it names. A path runs field,
// then row and column for a table cell, then item for a checklist.
function toFieldErrors(tool: ToolDefinition, issue: z.core.$ZodIssue) {
  const [key, step, column] = issue.path
  const field = tool.fields.find((entry) => entry.key === key)
  const row = z.number().safeParse(step).data
  const inTable = field?.type === "table" && row !== undefined

  const at = {
    field: String(key),
    ...(inTable && { row }),
    ...(inTable && column !== undefined && { column: String(column) }),
  }

  if (issue.code !== "unrecognized_keys") {
    return [{ ...at, message: issue.message }]
  }

  if (field?.type === "itemGrid") {
    return [{ ...at, message: "Not an answer of this grid" }]
  }

  return issue.keys.map((unknown): FieldError => {
    if (key === undefined) {
      return { field: unknown, message: "Not a field of this tool" }
    }

    if (inTable && column === undefined) {
      return { ...at, column: unknown, message: "Not a column of this table" }
    }

    return { ...at, message: `Not an item of this checklist: "${unknown}"` }
  })
}

const blank = z.union([
  z.undefined(),
  z.null(),
  z.string().trim().length(0),
  z.array(z.unknown()).length(0),
])

function isMissing(
  field: Field | Column,
  value: JsonObject[string] | undefined
) {
  if (blank.safeParse(value).success) {
    return true
  }

  if (field.type !== "checklist") {
    return false
  }

  // A checklist is filled once every item is answered.
  const answers = z.record(z.string(), z.boolean()).safeParse(value).data ?? {}

  return field.items.some((item) => !(item in answers))
}

const rowsOf = z.array(z.record(z.string(), z.unknown()))

// Whether nothing is written in the row: every column the person writes is
// empty, or still holds the option it starts as, such as RND.D1.1's stages
// still Pending.
function blankRow(table: TableField, row: z.output<typeof rowsOf>[number]) {
  return table.columns
    .filter(
      (column) => !column.systemFilled && !column.inherited && !column.numbered
    )
    .every(
      (column) =>
        blank.safeParse(row[column.key]).success ||
        (column.startsAs !== undefined && row[column.key] === column.startsAs)
    )
}

// The places of the rows a table passes by at submit (`blankRowsIgnored`)
// because nothing is written in them. None for any other table.
export function blankRowPlaces(
  table: TableField,
  value: JsonObject[string]
): number[] {
  if (!table.blankRowsIgnored) {
    return []
  }

  return (rowsOf.safeParse(value).data ?? []).flatMap((row, index) =>
    blankRow(table, row) ? [index] : []
  )
}

// The payload with the blank rows of each table that drops them on submit
// (`blankRowsDropped`) left out, such as RND.D1.1's unused starting rows,
// so the locked record holds only the rows written in.
export function withoutBlankRows(
  toolId: string,
  payload: JsonObject
): JsonObject {
  const tool = tools.getTool(toolId)

  const dropped = (tool?.fields ?? []).flatMap((field) => {
    if (field.type !== "table" || !field.blankRowsDropped) {
      return []
    }

    const blanks = new Set(blankRowPlaces(field, payload[field.key]))

    if (blanks.size === 0) {
      return []
    }

    const rows = rowsOf.safeParse(payload[field.key]).data ?? []

    return [
      [
        field.key,
        // SAFETY: rows are the payload's own JSON objects, filtered.
        rows.filter((_, index) => !blanks.has(index)) as JsonObject[],
      ],
    ]
  })

  return dropped.length === 0
    ? payload
    : { ...payload, ...Object.fromEntries(dropped) }
}

// The rows that count at submit: every row, or, in a table that passes blank
// rows by (`blankRowsIgnored`), those with something written in them.
function countedRows(table: TableField, value: JsonObject[string]) {
  return (rowsOf.safeParse(value).data ?? []).flatMap((row, index) =>
    table.blankRowsIgnored && blankRow(table, row) ? [] : [{ row, index }]
  )
}

// At submit, a required column must be answered in every row of its table.
function unansweredCells(table: TableField, value: JsonObject[string]) {
  const required = table.columns.filter(
    (column) => (column.required || column.usedWhen) && column.type !== "list"
  )

  const first = table.columns[0]!.key
  const optional = table.optionalRows ?? []

  // A column needed only in a row holding an answer, such as a comment on a
  // check marked Fail.
  const answered = table.columns.filter((column) => column.requiredWhen)

  // A column needed in every row but one holding a value, such as a type
  // for every requirement not written as "N/A".
  const unless = table.columns.filter((column) => column.requiredUnless)

  // A column needed in a row where another is answered, such as an evoked
  // function's description once the function is written.
  const paired = table.columns.filter((column) => column.requiredWith)

  // A cell's text, read trimmed and in any case; anything else reads as "".
  const textOf = z
    .string()
    .catch("")
    .transform((cell) => cell.trim().toLowerCase())

  const holds = (cell: string, value: string) =>
    cell === value.trim().toLowerCase()

  // A date that must not come before another of its row, such as a
  // phase's end before its start.
  const ordered = table.columns.filter((column) => column.notBefore)

  const notPast = table.columns.filter(
    (column) => column.type === "date" && "notPast" in column && column.notPast
  )

  const today = new Date().toISOString().slice(0, 10)

  const depends = table.columns.filter(
    (column) => "dependsOn" in column && column.dependsOn !== undefined
  )

  const dayOf = z.iso.date().catch("")

  const labelOf = (key: string) =>
    table.columns.find((column) => column.key === key)?.label ?? key

  // A list cell, such as P4.1a's options, needs an item, and each item
  // its required parts, each named by its label.
  const lists = table.columns.flatMap((column) =>
    column.type === "list" ? [column] : []
  )

  // What goes before a list item's letter: the row's `labelAfter` column,
  // its number or its text as shown, such as its FID.
  const afterOf = (column: ListColumn) =>
    table.columns.find((other) => other.key === column.labelAfter)

  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- parsed inside
  const named = (row: unknown, index: number, message: string) => {
    const name = rowNameOf(table, row, index)

    return name === undefined ? message : `${name}: ${message}`
  }

  return countedRows(table, value).flatMap(({ row, index }) => [
    ...lists.flatMap((column) =>
      unmetListCell(
        column,
        listItems.parse(row[column.key]),
        afterOf(column) &&
          (rowNumber(afterOf(column)!, index, row) ??
            z.string().catch("").parse(row[afterOf(column)!.key]))
      ).map((message): FieldError => ({
        field: table.key,
        row: index,
        column: column.key,
        message: named(row, index, message),
      }))
    ),
    ...notPast
      .filter((column) => {
        const day = dayOf.parse(row[column.key])

        return day !== "" && day < today
      })
      .map((column): FieldError => ({
        field: table.key,
        row: index,
        column: column.key,
        message: named(row, index, "The date can't be in the past"),
      })),
    ...ordered
      .filter((column) => {
        const day = dayOf.parse(row[column.key])
        const from = dayOf.parse(row[column.notBefore!])

        return day !== "" && from !== "" && day < from
      })
      .map((column): FieldError => ({
        field: table.key,
        row: index,
        column: column.key,
        message: named(
          row,
          index,
          `Must be on or after the ${labelOf(column.notBefore!)}`
        ),
      })),
    ...required
      .filter(() => !optional.includes(String(row[first])))
      // A cell shown as a preview is never written (rowPreviews).
      .filter(
        (column) => rowPreviewsOf(column.rowPreviews?.[index]).length === 0
      )
      .filter(
        (column) =>
          isUsed(column, row) && blank.safeParse(row[column.key]).success
      )
      .map((column): FieldError => ({
        field: table.key,
        row: index,
        column: column.key,
        message: named(
          row,
          index,
          column.type === "drawing" ? emptyDrawing : "Required"
        ),
      })),
    ...answered
      .filter(
        (column) =>
          !column.required &&
          row[column.requiredWhen!.column] === column.requiredWhen!.is &&
          blank.safeParse(row[column.key]).success
      )
      .map((column): FieldError => ({
        field: table.key,
        row: index,
        column: column.key,
        message: column.requiredWhen!.message,
      })),
    ...unless
      .filter(
        (column) =>
          !holds(
            textOf.parse(row[column.requiredUnless!.column]),
            column.requiredUnless!.is
          ) && blank.safeParse(row[column.key]).success
      )
      .map((column): FieldError => ({
        field: table.key,
        row: index,
        column: column.key,
        message: "Required",
      })),
    ...depends
      .filter(
        (column) =>
          "dependsOn" in column &&
          column.dependsOn !== undefined &&
          !blank.safeParse(row[column.key]).success &&
          blank.safeParse(row[column.dependsOn]).success
      )
      .map((column): FieldError => {
        const dependsOn = "dependsOn" in column ? column.dependsOn : undefined

        return {
          field: table.key,
          row: index,
          column: column.key,
          message: named(row, index, `Pick ${labelOf(dependsOn ?? "")} first`),
        }
      }),
    ...paired
      .filter(
        (column) =>
          !blank.safeParse(row[column.requiredWith!]).success &&
          blank.safeParse(row[column.key]).success
      )
      .map((column): FieldError => ({
        field: table.key,
        row: index,
        column: column.key,
        message: `Required with the ${labelOf(column.requiredWith!)}`,
      })),
  ])
}

// What a table's `rowName` calls a row, or nothing for a table with none.
// A numbered column is named as it shows, such as D6.5.2a's "Item ID 2.0",
// since its number is never stored.
// oxlint-disable-next-line anti-slop/no-unknown-parameters -- parsed inside
export function rowNameOf(table: TableField, row: unknown, index: number) {
  const rule = table.rowName

  if (!rule) return undefined

  const numbered = table.columns.find((each) => each.key === rule.column)
  const rec = z.record(z.string(), z.unknown()).catch({}).parse(row)
  const shown = numbered ? rowNumber(numbered, index, rec) : undefined

  if (shown !== undefined) return `${rule.fallback} ${shown}`

  const value = z.string().catch("").parse(rec[rule.column]).trim()

  return value === "" ? `${rule.fallback} ${index + 1}` : value
}

// At submit, a column whose values must differ, such as D6.5.2's Part
// Number: each row holding a value another row holds too, read trimmed and
// in any case, names the other rows.
function repeatedValues(
  table: TableField,
  value: JsonObject[string]
): FieldError[] {
  const rows = objectRows(value)

  const nameOf = (index: number) =>
    rowNameOf(table, rows[index], index) ?? `Row ${index + 1}`

  return table.columns
    .filter((column) => column.unique)
    .flatMap((column) => {
      const cells = rows.map((row) =>
        z.string().catch("").parse(row[column.key]).trim().toLowerCase()
      )

      return cells.flatMap((cell, index) => {
        const others = cells.flatMap((other, at) =>
          cell !== "" && other === cell && at !== index ? [nameOf(at)] : []
        )

        return others.length === 0
          ? []
          : [
              {
                field: table.key,
                row: index,
                column: column.key,
                message: `${nameOf(index)}: the same ${column.label} as ${others.join(", ")}`,
              },
            ]
      })
    })
}

// At submit, the tool's columns that must differ across tables, such as
// D7.1's Part Number: each row holding a value a row of another of those
// tables holds too, read trimmed and in any case, names the other rows.
// Repeats within one table are the column's own `unique`.
function repeatedAcross(tool: ToolDefinition, payload: JsonObject) {
  return (tool.uniqueAcross ?? []).flatMap((rule) => {
    const cells = rule.tables.flatMap((key) => {
      const table = tool.fields.find((field) => field.key === key)

      if (table?.type !== "table") {
        return []
      }

      return objectRows(payload[key]).map((row, index) => ({
        table,
        index,
        name: rowNameOf(table, row, index) ?? `Row ${index + 1}`,
        value: z
          .string()
          .catch("")
          .parse(row[rule.column])
          .trim()
          .toLowerCase(),
      }))
    })

    return cells.flatMap((cell): FieldError[] => {
      const others = cells.filter(
        (other) =>
          cell.value !== "" &&
          other.value === cell.value &&
          other.table.key !== cell.table.key
      )

      if (others.length === 0) {
        return []
      }

      const label =
        cell.table.columns.find((column) => column.key === rule.column)
          ?.label ?? rule.column

      return [
        {
          field: cell.table.key,
          row: cell.index,
          column: rule.column,
          message: `${cell.name}: the same ${label} as ${others.map((other) => other.name).join(", ")}`,
        },
      ]
    })
  })
}

// A table's rows as saved, each a row of JSON cells, or none.
const jsonRows = z.array(z.record(z.string(), z.json())).catch([])

function objectRows(value: JsonObject[string] | undefined) {
  return jsonRows.parse(value)
}

// At submit, a table that picks one of its rows has exactly one picked, with
// the columns the pick needs answered in that row.
function unpicked(table: TableField, value: JsonObject[string]): FieldError[] {
  const rule = table.pickOne

  if (!rule) {
    return []
  }

  const rows = objectRows(value)

  const picked = rows.flatMap((row, index) =>
    row[rule.column] === true ? [index] : []
  )

  if (picked.length !== 1) {
    return [{ field: table.key, message: "Pick one option" }]
  }

  const row = rows[picked[0]!]!

  return table.columns
    .filter((column) => rule.needs?.includes(column.key))
    .filter((column) => isMissing(column, row[column.key]))
    .map(({ key }) => ({
      field: table.key,
      row: picked[0]!,
      column: key,
      message: "Required for the option picked",
    }))
}

const textOf = z.string().catch("")

// At submit, a fixed row's cell that picks from its own options
// (`rowOptions`) holds one of them, such as D10.6's Verified or Not
// verified. An empty cell is Required's to report.
function unofferedPicks(
  table: TableField,
  value: JsonObject[string]
): FieldError[] {
  const rows = objectRows(value)

  return table.columns.flatMap((column) =>
    rows.flatMap((row, index) => {
      const offered = rowOptionsAt(column, index)
      const picked = textOf.parse(row[column.key])

      return offered && picked !== "" && !offered.includes(picked)
        ? [
            {
              field: table.key,
              row: index,
              column: column.key,
              message: `Pick one of: ${offered.join(", ")}`,
            },
          ]
        : []
    })
  )
}

// At submit, a pick of a name or code another table of the record lists
// (a "column" source), such as D6.5.1's Key D variant from Key A's codes,
// names one that table holds.
function unheldPicks(
  tool: ToolDefinition,
  table: TableField,
  payload: JsonObject
): FieldError[] {
  return table.columns.flatMap((column) => {
    const source =
      column.type === "select" && column.optionsFromPeople?.from === "column"
        ? column.optionsFromPeople
        : undefined

    if (!source || column.type !== "select") {
      return []
    }

    const held = [...namesIn(payload, source), ...column.options]

    const listed =
      tool.fields.find((field) => field.key === source.field)?.label ??
      source.field

    return objectRows(payload[table.key]).flatMap((row, index) => {
      const picked = z.string().catch("").parse(row[column.key]).trim()

      return picked !== "" && !held.includes(picked)
        ? [
            {
              field: table.key,
              row: index,
              column: column.key,
              message: `Must be one listed in ${listed}`,
            },
          ]
        : []
    })
  })
}

// A select option that is refused while some fixed rows of a table hold a
// value. The refusal names those rows by their fixed labels.
function blockedChoice(
  tool: ToolDefinition,
  field: Field,
  payload: JsonObject
): FieldError | undefined {
  if (
    field.type !== "select" ||
    !field.blockedWhile ||
    payload[field.key] !== field.blockedWhile.option
  ) {
    return undefined
  }

  const rule = field.blockedWhile
  const table = tool.fields.find((entry) => entry.key === rule.table)
  const labels = table?.type === "table" ? (table.prefilledRows ?? []) : []

  const named = (rowsOf.safeParse(payload[rule.table]).data ?? []).flatMap(
    (row, index) =>
      row[rule.column] === rule.value
        ? [`"${labels[index] ?? `Row ${index + 1}`}"`]
        : []
  )

  return named.length === 0
    ? undefined
    : { field: field.key, message: `${rule.message}: ${named.join(", ")}` }
}

// Checks `payload` against the tool's definition and returns every problem
// together. Types, options, table cells, blocked options, and unknown,
// inherited, system-filled or read-only fields are checked on every write.
// Required fields and required table columns are checked only when
// `forSubmit` is set, so a draft can be saved incomplete.
// `review` checks, at submit, the fields only the approver fills
// (`reviewFields`) instead of the writer's, as the approver signs.
export function validateRecord(
  toolId: string,
  payload: JsonObject,
  options: { forSubmit: boolean; review?: boolean }
): Validation {
  const tool = tools.getTool(toolId)

  if (!tool) {
    throw new UnknownToolError(`${toolId} has no tool definition`)
  }

  return validateAgainst(tool, payload, options)
}

// The same for a definition the caller holds, so a form that is no tool, such as
// Academy's meeting minutes, is checked without being registered.
export function validateAgainst(
  tool: ToolDefinition,
  payload: JsonObject,
  options: { forSubmit: boolean; review?: boolean }
): Validation {
  const errors: FieldError[] = []
  const result = payloadSchema(tool.fields).safeParse(payload)

  if (!result.success) {
    for (const issue of result.error.issues) {
      errors.push(...toFieldErrors(tool, issue))
    }
  }

  const wrong = new Set(errors.map((error) => error.field))
  const reviewed = new Set(tool.reviewFields ?? [])

  // A skipped step's fields, such as P4.4a's canvas marked Not required,
  // are not asked for, and its reason is.
  for (const field of shownFields(tool, payload)) {
    if (wrong.has(field.key)) {
      continue
    }

    // The writer is never asked for the approver's fields, and the approver
    // only for theirs.
    if (
      options.forSubmit &&
      reviewed.has(field.key) !== Boolean(options.review)
    ) {
      continue
    }

    const blocked = blockedChoice(tool, field, payload)

    if (blocked) {
      errors.push(blocked)
    }

    if (!options.forSubmit) {
      continue
    }

    if (field.type === "scoreGrid") {
      errors.push(...unmetScoreGrid(field, payload[field.key]))

      continue
    }

    // What is missing depends on the items and rows it follows
    // (unmetItemGrids in records/item-grids.ts).
    if (field.type === "itemGrid") {
      continue
    }

    if (field.type === "conceptGrid") {
      if (options.forSubmit) {
        errors.push(...unmetConceptGrid(field, payload[field.key]))
      }

      continue
    }

    const rows = field.type === "table" ? objectRows(payload[field.key]) : []

    const isShort =
      field.type === "table" &&
      field.leastRows !== undefined &&
      rows.length < field.leastRows

    if (isShort) {
      errors.push({ field: field.key, message: tooFewRows(field) })
    }

    if (
      field.required &&
      !isShort &&
      (isMissing(field, payload[field.key]) ||
        (field.type === "table" &&
          field.blankRowsIgnored &&
          countedRows(field, payload[field.key]).length === 0))
    ) {
      errors.push({
        field: field.key,
        message: field.type === "drawing" ? emptyDrawing : "Required",
      })
    } else if (field.type === "table") {
      errors.push(
        ...unansweredCells(field, payload[field.key]),
        ...unpicked(field, payload[field.key]),
        ...unofferedPicks(field, payload[field.key]),
        ...unheldPicks(tool, field, payload),
        ...goneRowPicks(field.columns, objectRows(payload[field.key])).map(
          ({ pick, ...cell }) => ({
            field: field.key,
            ...cell,
            message: `${pick} ${NOT_AN_OPTION}`,
          })
        ),
        ...repeatedValues(field, payload[field.key])
      )
    }
  }

  if (options.forSubmit && !options.review) {
    errors.push(...repeatedAcross(tool, payload), ...outOfOrder(tool, payload))
  }

  return errors.length === 0 ? { ok: true, payload } : { ok: false, errors }
}

// A date field before the date it must not come before (`notBefore`), such
// as D11.1's Target Delivery Date before the dispatch date, or before today
// (`notPast`), such as D12.1's Scheduled Date. A date not given yet is
// Required's to report.
function outOfOrder(tool: ToolDefinition, payload: JsonObject): FieldError[] {
  const day = z.iso.date().catch("")

  const today = new Date().toISOString().slice(0, 10)

  // A field a skipped step keeps is not asked for, so its date is not
  // checked either.
  return shownFields(tool, payload).flatMap((field): FieldError[] => {
    const date = field.type === "date" ? day.parse(payload[field.key]) : ""

    if (date === "") {
      return []
    }

    if ("notPast" in field && field.notPast && date < today) {
      return [{ field: field.key, message: "The date can't be in the past" }]
    }

    if (!("notBefore" in field) || !field.notBefore) {
      return []
    }

    const from = day.parse(payload[field.notBefore])
    const before = tool.fields.find((each) => each.key === field.notBefore)

    return from !== "" && date < from
      ? [
          {
            field: field.key,
            message: `Must be on or after the ${before?.label ?? field.notBefore}`,
          },
        ]
      : []
  })
}

export function assertValid(
  toolId: string,
  payload: JsonObject,
  options: { forSubmit: boolean; review?: boolean }
): JsonObject {
  const validation = validateRecord(toolId, payload, options)

  if (!validation.ok) {
    throw new ValidationError(validation.errors)
  }

  return validation.payload
}
