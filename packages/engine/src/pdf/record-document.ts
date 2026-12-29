import { z } from "zod"

import { getApp } from "../app/app-definition"
import type { JsonObject, JsonValue } from "../db/schema"
import { amountOf, countsDays, daysText } from "../fields/computed-columns"
import { conceptGridOf, conceptNameAt } from "../fields/concept-grid"
import { drawingOf, type Drawing } from "../fields/diagrams"
import { drawingOfValue } from "../fields/drawing-value"
import { fileIdOf } from "../fields/file-reference"
import { fixedValue, rowNumber, startingFixedRows } from "../fields/fixed-rows"
import {
  itemLabel,
  listItems,
  textPartOf,
  type ListColumn,
} from "../fields/list-cell"
import { idOfOption, pickName, picksOf } from "../fields/multi-pick"
import { drawingOfSignature } from "../fields/on-site-signature"
import { rowPreviewsOf } from "../fields/pdf-preview"
import {
  bandOf,
  groupBelieves,
  groupTitle,
  groupTotal,
  scoreGridOf,
  shownScore,
} from "../fields/score-grid"
import { shownFields } from "../fields/skippable"
import { isUnneededCell } from "../fields/unneeded-rows"
import { cellLabel, isUsed, toneOf } from "../fields/used-cells"
import { itemGridSections } from "./item-grid-sections"
import type {
  Column,
  Field,
  FieldType,
  PreviewSource,
  TableField,
  ToolDefinition,
} from "../tools/define-tool"
import { fillText, type Fills } from "../tools/placeholders"

// What an empty answer shows.
export const EMPTY = "—"

// What a cell the row's choice does not use shows, as on the screen, such as Up
// to of a target that is not Between two.
const UNUSED = "-"

// What the app calls the documents its tools show as PDF previews. An app that
// has none leaves it out, and each is then called what the definition says.
export type PreviewNames = {
  nameOf: (source: PreviewSource) => string
  // Whether the project has the tool, asked for a cell's second preview and on.
  has: (tool: string) => boolean
}

const asDefined: PreviewNames = {
  nameOf: (source) => {
    if ("file" in source) {
      return source.title
    }

    if ("upload" in source) {
      return `${source.upload.tool} ${source.upload.field}`
    }

    return "tool" in source ? source.tool : "Approved invoice"
  },
  has: () => true,
}

// A tool's record laid out as a document: the sections of the tool page, in
// its order and with its titles, each holding text only. Building it apart
// from drawing it keeps every rule about what is shown testable.
export type Section =
  | { kind: "rows"; title: string; rows: { label: string; value: string }[] }
  | {
      kind: "table"
      title: string
      columns: string[]
      rows: string[][]
      // What it says without rows. Left out, it says "No rows".
      emptySays?: string
      total?: string[]
      // Whether each column sets the first word of its cells in bold, such
      // as P3b.1's function names; left out when none does.
      boldFirstWord?: boolean[]
      // How each column colours its options, such as D6.5.4's Pass in
      // green and Fail in red; left out when none does.
      tones?: (Record<string, "good" | "bad" | "done"> | undefined)[]
      // The pictures of a picture column, such as D6.5.2a's components:
      // each its cell, by row and column, and its upload ID, drawn as a
      // thumbnail in place of the file's name. `png` is its bytes once read
      // and `jpg` says they are a JPG (readPictures in pictures.ts).
      pictures?: {
        row: number
        column: number
        image: string
        png?: Buffer
        jpg?: boolean
      }[]
    }
  | { kind: "text"; title: string; text: string }
  | { kind: "list"; title: string; items: string[] }
  // A diagram the app draws from the record, such as P3a.1's.
  | { kind: "diagram"; title: string; drawing: Drawing }
  // A canvas drawn by hand, such as P3a.3's: its picture's upload ID, or
  // nothing while the canvas is empty. `png` is the picture's bytes, once
  // read for drawing (readPictures in pictures.ts).
  // A signature drawn on site, such as D11.1's driver's, is drawn small
  // (`signature`).
  | {
      kind: "drawing"
      title: string
      image?: string
      png?: Buffer
      signature?: boolean
    }
  // A concept-synthesis grid: fixed function rows and concept columns A, B, C...
  // Each cell shows the picked option and its picture.
  | {
      kind: "conceptGrid"
      title: string
      rowLabel: string
      nameLabel: string
      remarksLabel: string
      concepts: string[]
      rows: {
        fid: string
        name: string
        cells: { pick: string; image?: string; png?: Buffer }[]
        remark: string
      }[]
    }
  // A table with a list cell, such as P4.1a's matrix: each row its cells
  // before the list as its heading, such as "1" and "Position Meat", the
  // list's items as cards, each its label, its texts and its picture's
  // upload ID, and the cells after the list as notes, such as Remarks.
  | {
      kind: "cardTable"
      title: string
      cardsTitle: string
      rows: {
        heading: { text: string; bold: boolean }[]
        cards: Card[]
        notes: { label: string; value: string }[]
      }[]
    }

export type Card = {
  label: string
  lines: string[]
  image?: string
  png?: Buffer
}

// A saved answer is JSON; a missing one reads as undefined.
type Answer = JsonValue | undefined

type Row = Record<string, JsonValue>

const signature = z.object({ signedBy: z.string(), signedAt: z.string() })

const flags = z.record(z.string(), z.boolean()).catch({})

const row = z.record(z.string(), z.json())

const tableRows = z.array(row).catch([])

// A typed or worked-out amount: a number, or text that reads as one.
const amount = z.coerce.number().refine(Number.isFinite)

// Text, a number or a yes or no, as one line of text.
const scalar = z.union([z.string(), z.number(), z.boolean()]).transform(String)

const words = z.string()

const isoDay = /^\d{4}-\d{2}-\d{2}$/

const money = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const dayFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
})

function day(text: string) {
  const when = new Date(text)

  return Number.isNaN(when.getTime()) ? text : dayFormat.format(when)
}

const timeFormat = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
})

// A day and the time on it, such as "21 Jun 2027, 06:42".
function dayAndTime(text: string) {
  const when = new Date(text)

  return Number.isNaN(when.getTime())
    ? text
    : `${dayFormat.format(when)}, ${timeFormat.format(when)}`
}

function inCurrency(total: number) {
  return `${getApp().currency} ${money.format(total)}`
}

// A file shows as its name: an upload by the name it was sent with, a web
// link as the link.
function fileName(reference: string, names: ReadonlyMap<string, string>) {
  const id = fileIdOf(reference)

  if (id) {
    return names.get(id) ?? "Uploaded file"
  }

  return reference
}

type PlainType =
  | "text"
  | "longText"
  | "number"
  | "date"
  | "boolean"
  | "currency"
  | "percentage"
  | "email"
  | "time"
  | "fileLink"

// A field or column whose answer is one line of text, a number or a yes or no.
type PlainCell = Extract<
  Field | Column,
  { type: PlainType } | { type: "select" }
>

// An answer that holds text, a number or a yes or no, by the type of its
// field or column. `isWorded` is true for one stored or worked out as text.
function plainText(
  cell: PlainCell,
  text: string,
  names: ReadonlyMap<string, string>,
  isWorded: boolean
): string {
  switch (cell.type) {
    case "boolean": {
      return text === "true" ? "Yes" : "No"
    }

    case "currency": {
      // Worked out by the app, it reads as the screen words it.
      if ("computed" in cell && cell.computed && isWorded) {
        return text
      }

      const parsed = amount.safeParse(text)

      return parsed.success ? inCurrency(parsed.data) : text
    }

    case "percentage": {
      return `${text}%`
    }

    case "date": {
      return isoDay.test(text) ? day(`${text}T00:00:00Z`) : text
    }

    case "fileLink": {
      return fileName(text, names)
    }

    case "text":
    case "longText":
    case "number":
    case "email":
    case "time":
    case "select": {
      return text
    }
  }
}

// One answer as text, by the type of the field or column that holds it.
// `inRow` is true for a table's cell. A type that is new fails the type check
// here until it says how it reads.
export function textOf(
  cell: Field | Column,
  answer: Answer,
  names: ReadonlyMap<string, string> = new Map(),
  previews: PreviewNames = asDefined,
  inRow = false
): string {
  switch (cell.type) {
    // A row's signature, such as a technician's on D8.3 or the Workshop
    // Supervisor's sign-off of a D8.1 task, names its time too: several are
    // given in one shift.
    case "signature": {
      const signed = signature.safeParse(answer)

      const when = inRow ? dayAndTime : day

      return signed.success
        ? `Signed by ${signed.data.signedBy} on ${when(signed.data.signedAt)}`
        : "Not signed"
    }

    case "checklist": {
      const answers = flags.parse(answer)

      return cell.items
        .map((item) => `${item}: ${answers[item] ? "Yes" : "No"}`)
        .join("\n")
    }

    case "instruction": {
      return cell.content
    }

    case "staticList": {
      return cell.items.join("\n")
    }

    case "list": {
      const textParts = cell.fields.filter((part) => part.type !== "drawing")
      const items = listItems.parse(answer)

      if (items.length === 0) {
        return EMPTY
      }

      return items
        .map((item, index) => {
          const label = itemLabel(undefined, index, cell.labels)

          const parts = textParts.flatMap((part) => {
            const text = textPartOf(item, part.key)

            if (text === "") {
              return []
            }

            return textParts.length > 1 ? [`${part.label}: ${text}`] : [text]
          })

          return parts.length > 0 ? `${label}. ${parts.join("; ")}` : label
        })
        .join("\n")
    }

    // The PDF it shows is not drawn into this one, only named.
    // A table's preview column names its source row by row, in cellText.
    case "pdfPreview": {
      return "source" in cell ? previews.nameOf(cell.source) : EMPTY
    }

    // Drawn as sections of their own (sectionsOf), never as a line of text.
    case "table":
    case "diagram":
    case "drawing":
    case "conceptGrid":
    case "scoreGrid":
    case "itemGrid": {
      return EMPTY
    }

    case "select":
    case "text":
    case "longText":
    case "number":
    case "date":
    case "boolean":
    case "currency":
    case "percentage":
    case "email":
    case "time":
    case "fileLink": {
      const text = scalar.safeParse(answer)

      if (!text.success || text.data === "") {
        return EMPTY
      }

      if (cell.type === "select" && "multiple" in cell && cell.multiple) {
        const picks = picksOf(text.data)

        if (picks.length === 0) {
          return EMPTY
        }

        return (
          picks
            .map((pick) => {
              const option = cell.options.find(
                (each) => idOfOption(each) === pick
              )

              return cell.showsNames ? pickName(cell, pick) : (option ?? pick)
            })
            // A name may hold a comma.
            .join(cell.showsNames ? "; " : ", ")
        )
      }

      if (cell.type === "select" && "storesId" in cell && cell.storesId) {
        const option = cell.options.find(
          (each) => idOfOption(each) === text.data
        )

        return option ?? text.data
      }

      return plainText(cell, text.data, names, words.safeParse(answer).success)
    }
  }
}

// The table's rows as saved. A table with fixed rows always has them, so
// before anything is saved they show with only their labels, or with the
// values they fix.
function rowsOf(field: TableField, answer: Answer): Row[] {
  const saved = tableRows.parse(answer)

  if (saved.length === 0 && field.fixedRows) {
    return startingFixedRows(field)
  }

  const labels = field.prefilledRows ?? field.lockedRows

  if (saved.length > 0 || !labels) {
    return saved
  }

  const first = field.columns[0]!.key

  return labels.map((label) => ({ [first]: label }))
}

function totalOf(field: TableField, rows: Row[], key: string) {
  // A total of working days, such as D4.8's, adds up each row's "15 Days".
  if (countsDays(field.columns.find((column) => column.key === key))) {
    const days = rows.reduce(
      (total, each) => total + (amountOf(each[key]) ?? 0),
      0
    )

    return field.columns.map((column, index) =>
      column.key === key
        ? daysText(days)
        : index === 0
          ? (field.subtotalLabel ?? "Subtotal")
          : ""
    )
  }

  const sum = rows.reduce((total, each) => {
    const parsed = amount.safeParse(each[key] ?? "")

    return each[key] === "" || !parsed.success ? total : total + parsed.data
  }, 0)

  return field.columns.map((column, index) => {
    if (column.key === key) {
      return inCurrency(sum)
    }

    return index === 0 ? (field.subtotalLabel ?? "Subtotal") : ""
  })
}

// One cell: a row's number, a fixed value with its [bracketed] names filled
// in, or the answer.
function cellText(
  field: TableField,
  column: Column,
  row: Row,
  index: number,
  names: ReadonlyMap<string, string>,
  fills: Fills,
  previews: PreviewNames = asDefined
) {
  const numbered = rowNumber(column, index, row)

  if (numbered !== undefined) {
    return numbered
  }

  const fixed = fixedValue(field, index, column.key)

  if (
    fixed === undefined &&
    (!isUsed(column, row) || isUnneededCell(field, index, column))
  ) {
    return UNUSED
  }

  // A row's PDF preview is named, as a preview field is, in a preview
  // column or in place of another column's input (rowPreviews). A row the
  // app fills names it itself, such as D9.7's "D9.3 · Run 2".
  if (column.type === "pdfPreview") {
    const named = scalar.safeParse(row[column.key])

    return fixed !== undefined
      ? previews.nameOf({ tool: fixed })
      : named.success && named.data !== ""
        ? named.data
        : EMPTY
  }

  // Several previews are named one after another, a later one only where
  // the project has it, such as D10.3's brief and Pr-Set.
  const previewed = rowPreviewsOf(column.rowPreviews?.[index]).filter(
    (tool, place) => place === 0 || previews.has(tool)
  )

  if (previewed.length > 0) {
    return previewed.map((tool) => previews.nameOf({ tool })).join(", ")
  }

  return fixed === undefined
    ? textOf(column, row[column.key], names, previews, true)
    : fillText(fixed, fills)
}

// A list cell's items as cards: each its label after the row's
// `labelAfter` cell, its texts, and its first picture's upload ID.
function cardsOf(
  field: TableField,
  column: ListColumn,
  row: Row,
  index: number
): Card[] {
  const afterColumn = field.columns.find(
    (other) => other.key === column.labelAfter
  )

  const after = afterColumn
    ? (rowNumber(afterColumn, index, row) ??
      scalar.catch("").parse(row[afterColumn.key]))
    : undefined

  return listItems.parse(row[column.key]).map((item, at) => {
    const picture = column.fields.find((part) => part.type === "drawing")
    const image = picture ? drawingOfValue(item[picture.key])?.image : undefined
    const textParts = column.fields.filter((part) => part.type !== "drawing")

    return {
      label: itemLabel(after, at, column.labels),
      lines: textParts.flatMap((part) => {
        const text = textPartOf(item, part.key)

        if (text === "") {
          return []
        }

        return textParts.length > 1 ? [`${part.label}: ${text}`] : [text]
      }),
      image: image ? fileIdOf(image) : undefined,
    }
  })
}

function cardTableSection(
  field: TableField,
  list: ListColumn,
  answer: Answer,
  names: ReadonlyMap<string, string>,
  fills: Fills,
  previews?: PreviewNames
): Section {
  const at = field.columns.indexOf(list)

  return {
    kind: "cardTable",
    title: field.label,
    cardsTitle: list.label,
    rows: rowsOf(field, answer).map((each, index) => ({
      heading: field.columns.slice(0, at).map((column) => ({
        text: cellText(field, column, each, index, names, fills, previews),
        bold: column.emphasis === "firstWord",
      })),
      cards: cardsOf(field, list, each, index),
      notes: field.columns
        .slice(at + 1)
        .filter((column) => column.type !== "list")
        .map((column) => ({
          label: column.label,
          value: cellText(field, column, each, index, names, fills, previews),
        })),
    })),
  }
}

// A table with a canvas in each row, such as P4.5b's organ structure for
// each synthesis: each row as a block, its cells in order, the text ones as
// rows headed by the row's first cell and each canvas as its picture.
function drawingTableSections(
  field: TableField,
  answer: Answer,
  names: ReadonlyMap<string, string>,
  fills: Fills,
  previews?: PreviewNames
): Section[] {
  return rowsOf(field, answer).flatMap((row, index) => {
    const heading =
      cellText(field, field.columns[0]!, row, index, names, fills, previews) ||
      `${field.label} ${index + 1}`

    const sections: Section[] = []
    let pending: { label: string; value: string }[] = []

    const flush = () => {
      if (pending.length > 0) {
        sections.push({ kind: "rows", title: heading, rows: pending })
        pending = []
      }
    }

    for (const column of field.columns.slice(1)) {
      if (column.type === "drawing") {
        flush()

        const image = drawingOfValue(row[column.key])?.image

        sections.push({
          kind: "drawing",
          title: `${heading}: ${column.label}`,
          image: image ? fileIdOf(image) : undefined,
        })

        continue
      }

      // A cell left empty, such as Decision on a synthesis not selected,
      // is left out of the block.
      const value = cellText(field, column, row, index, names, fills, previews)

      if (value === EMPTY) {
        continue
      }

      pending.push({
        label: column.label,
        value,
      })
    }

    flush()

    return sections
  })
}

// A table whose rows are cards on the screen, such as Academy's calculations: each row
// as a block under its name, without the cells it does not use, as a table of all their
// columns would not fit a page.
function cardSections(
  field: TableField,
  rows: Row[],
  names: ReadonlyMap<string, string>,
  fills: Fills,
  previews?: PreviewNames
): Section[] {
  const [first, ...others] = field.columns

  return rows.map((row, index) => ({
    kind: "rows",
    title: `${field.label}: ${cellText(field, first!, row, index, names, fills, previews)}`,
    rows: others
      .filter((column) => isUsed(column, row))
      .map((column) => ({
        label: cellLabel(column, row),
        value: cellText(field, column, row, index, names, fills, previews),
      })),
  }))
}

const storedRows = z.array(z.record(z.string(), z.json()).catch({})).catch([])

const signerName = z.object({ signedBy: z.string() }).catch({ signedBy: "" })

// The drawings of a table's signatures given on site, such as each D11.3
// operator's, row by row, each titled by the column and the name signed.
function drawnRowSignatures(field: TableField, answer: Answer): Section[] {
  return storedRows.parse(answer).flatMap((row, index) =>
    field.columns.flatMap((column): Section[] => {
      const drawing =
        column.type === "signature" && column.onSite
          ? drawingOfSignature(row[column.key])
          : undefined

      const image = drawing ? fileIdOf(drawing) : undefined

      if (!image) {
        return []
      }

      const name = signerName.parse(row[column.key]).signedBy

      return [
        {
          kind: "drawing",
          title: `${column.label}: ${name || `row ${index + 1}`}`,
          image,
          signature: true,
        },
      ]
    })
  )
}

function tableSection(
  field: TableField,
  answer: Answer,
  names: ReadonlyMap<string, string>,
  fills: Fills,
  previews?: PreviewNames
): Section {
  const list = field.columns.find(
    (column): column is ListColumn => column.type === "list"
  )

  if (list) {
    return cardTableSection(field, list, answer, names, fills, previews)
  }

  const rows = rowsOf(field, answer)

  const section: Section = {
    kind: "table",
    title: field.label,
    columns: field.columns.map((column) => column.label),
    rows: rows.map((each, index) =>
      field.columns.map((column) =>
        cellText(field, column, each, index, names, fills, previews)
      )
    ),
  }

  if (field.emptySays !== undefined) {
    section.emptySays = field.emptySays
  }

  if (field.subtotal !== undefined) {
    section.total = totalOf(field, rows, field.subtotal)
  }

  const pictures = rows.flatMap((each, row) =>
    field.columns.flatMap((column, index) => {
      const image =
        column.type === "fileLink" && (column.picture || column.pdfThumbnails)
          ? fileIdOf(reference.parse(each[column.key]))
          : undefined

      return image ? [{ row, column: index, image }] : []
    })
  )

  if (pictures.length > 0) {
    section.pictures = pictures
  }

  const bold = field.columns.map((column) => column.emphasis === "firstWord")

  if (bold.some(Boolean)) {
    section.boldFirstWord = bold
  }

  // By the words of a cell, so each text the app works out has the tone of its start.
  const tones = field.columns.map((column, index) =>
    column.type === "text" && column.tones
      ? Object.fromEntries(
          section.rows.flatMap((cells) => {
            const cell = cells[index]!
            const tone = toneOf(column, cell)

            return tone ? [[cell, tone] as const] : []
          })
        )
      : column.tones
  )

  if (tones.some(Boolean)) {
    section.tones = tones
  }

  return section
}

function conceptGridSection(
  field: Extract<Field, { type: "conceptGrid" }>,
  answer: Answer
): Section {
  const value = conceptGridOf(answer)

  return {
    kind: "conceptGrid",
    title: field.label,
    rowLabel: field.rowLabel,
    nameLabel: field.nameLabel,
    remarksLabel: field.remarks.label,
    concepts: value.concepts.map((_, index) =>
      conceptNameAt(field.conceptName, index)
    ),
    rows: value.rows.map((row, rowIndex) => ({
      fid: String(rowIndex + 1),
      name: row.name.trim() || EMPTY,
      cells: value.concepts.map((concept) => {
        const cell = concept.cells[rowIndex] ?? {}
        const image = cell.picture?.image

        return {
          pick: cell.pick?.trim() || EMPTY,
          image: image ? fileIdOf(image) : undefined,
        }
      }),
      remark: (value.remarks?.[rowIndex] ?? "").trim() || EMPTY,
    })),
  }
}

// A score grid, such as P4.3's Believe matrix, as plain tables: one per
// group, its criteria with their scores and the Believe value worked out,
// and its total under them, then the summary, one row per group with its
// total, what it means, the decision and the remarks. No formula is shown.
function scoreGridSections(
  field: Extract<Field, { type: "scoreGrid" }>,
  answer: Answer
): Section[] {
  const value = scoreGridOf(answer)
  const shown = (text: string) => (text === "" ? EMPTY : text)

  const groups = value.groups.map((group, index): Section => {
    const believes = groupBelieves(field, group)

    return {
      kind: "table",
      title: `${field.label}: ${groupTitle(field, value, index)}`,
      columns: [
        field.rowLabel,
        ...field.scores.map((each) => each.label),
        field.believe.label,
      ],
      rows: field.rows.map((criterion, row) => [
        `${row + 1}. ${criterion}`,
        ...field.scores.map((each) => {
          const score = group.scores[row]?.[each.key]

          return score === null || score === undefined
            ? EMPTY
            : score.toFixed(each.decimals)
        }),
        shown(shownScore(believes[row])),
      ]),
      total: [
        field.totalLabel,
        ...field.scores.map(() => ""),
        shown(shownScore(groupTotal(field, group))),
      ],
    }
  })

  const summary: Section = {
    kind: "table",
    title: field.summary.label,
    columns: [
      field.summary.idLabel,
      field.summary.scoreLabel,
      field.summary.bands.label,
      field.summary.decision.label,
      field.summary.remarks.label,
    ],
    rows: value.groups.map((group, index) => {
      const total = groupTotal(field, group)

      return [
        groupTitle(field, value, index),
        shown(shownScore(total)),
        shown(bandOf(field, total)),
        shown(group.decision ?? ""),
        shown(group.remarks?.trim() ?? ""),
      ]
    }),
  }

  return [...groups, summary]
}

// Where each type of field goes: a run of plain fields shares one box, as on the
// tool page, and the others get a section of their own. A type that is new fails
// the type check until it is here, so a screen never loses a part unseen.
const places = {
  text: "row",
  longText: "row",
  number: "row",
  date: "row",
  boolean: "row",
  currency: "row",
  percentage: "row",
  email: "row",
  time: "row",
  fileLink: "row",
  select: "row",
  pdfPreview: "row",
  table: "own",
  checklist: "own",
  signature: "own",
  instruction: "own",
  staticList: "own",
  diagram: "own",
  drawing: "own",
  conceptGrid: "own",
  scoreGrid: "own",
  itemGrid: "own",
} as const satisfies Record<FieldType, "row" | "own">

type OwnField = Extract<
  Field,
  {
    type: {
      [Type in FieldType]: (typeof places)[Type] extends "own" ? Type : never
    }[FieldType]
  }
>

function hasOwnSection(field: Field): field is OwnField {
  if (!Object.hasOwn(places, field.type)) {
    throw new Error(`A ${field.type} field has no place in the PDF`)
  }

  return places[field.type] === "own"
}

// A run of fields of one section. One that `continues` its section after a
// signature or a table in it, such as D11.3's Date after the Client Rep
// Signature, prints no second heading, once an earlier run printed it.
type Run = { title?: string; fields: Field[]; continues?: boolean }

// What stands under a table the app works out, such as why there is no winner.
function noteUnder(field: TableField, values: JsonObject): Section[] {
  const note = words
    .catch("")
    .parse(values[field.workedOut?.noteFrom ?? ""])
    .trim()

  return note === "" ? [] : [{ kind: "text", title: "", text: note }]
}

// The section, or sections, of a field that has its own.
function ownSections(
  tool: ToolDefinition,
  field: OwnField,
  values: JsonObject,
  names: ReadonlyMap<string, string>,
  fills: Fills,
  previews?: PreviewNames
): Section[] {
  const answer = values[field.key]

  switch (field.type) {
    case "table": {
      if (field.columns.some((column) => column.type === "drawing")) {
        return drawingTableSections(field, answer, names, fills, previews)
      }

      const rows = field.layout === "cards" ? rowsOf(field, answer) : []

      if (rows.length > 0) {
        return cardSections(field, rows, names, fills, previews)
      }

      // A table signed on site row by row, such as D11.3's operators, prints
      // each row's drawing small after the table, under whose it is.
      return [
        tableSection(field, answer, names, fills, previews),
        ...drawnRowSignatures(field, answer),
        ...noteUnder(field, values),
      ]
    }

    case "conceptGrid": {
      return [conceptGridSection(field, answer)]
    }

    case "scoreGrid": {
      return scoreGridSections(field, answer)
    }

    case "itemGrid": {
      return itemGridSections(field, values)
    }

    case "checklist": {
      const answers = flags.parse(answer)

      return [
        {
          kind: "table",
          title: field.label,
          columns: ["Item", "Done"],
          rows: field.items.map((item) => [item, answers[item] ? "Yes" : "No"]),
        },
      ]
    }

    case "staticList": {
      return [{ kind: "list", title: field.label, items: field.items }]
    }

    case "drawing": {
      const image = drawingOfValue(answer)?.image

      return [
        {
          kind: "drawing",
          title: field.label,
          image: image ? fileIdOf(image) : undefined,
        },
      ]
    }

    case "diagram": {
      return [
        {
          kind: "diagram",
          title: field.label,
          drawing: drawingOf(tool.fields, field, values),
        },
      ]
    }

    case "instruction": {
      return [{ kind: "text", title: field.label, text: textOf(field, answer) }]
    }

    case "signature": {
      const drawing = drawingOfSignature(answer)
      const image = drawing ? fileIdOf(drawing) : undefined

      // A signature drawn on site, such as D11.1's driver's, prints its
      // drawing small under who signed.
      return [
        { kind: "text", title: field.label, text: textOf(field, answer) },
        ...(image
          ? [{ kind: "drawing" as const, title: "", image, signature: true }]
          : []),
      ]
    }
  }
}

// The things a record's PDF draws, in the tool page's order: each run of plain fields
// that share a box, and each field with a section of its own.
function groupsOf(
  tool: ToolDefinition,
  values: JsonObject
): (Run | OwnField)[] {
  const parts: (Run | OwnField)[] = []

  // A skipped step's fields, such as P4.4a's canvas marked Not required, are
  // left out, and so are the switch and the reason of one not skipped.
  // Some reference previews are shown on screen but not repeated in the PDF.
  const skip = tool.skippable

  const printed = shownFields(tool, values).filter(
    (field) =>
      !field.hidden &&
      !(field.type === "pdfPreview" && field.showInPdf === false) &&
      !(field.key === skip?.switch && values[field.key] !== true)
  )

  // The sections whose heading has printed. A section that starts with a
  // signature, such as D11.4's 3.0, takes its heading on its first run.
  const headed = new Set<string>()

  for (const [at, field] of printed.entries()) {
    const last = parts.at(-1)

    if (hasOwnSection(field)) {
      parts.push(field)

      // A table or an instruction titled with its section, such as D11.4's
      // "By signing this document", prints that section's heading.
      if (field.section !== undefined && field.label === field.section) {
        headed.add(field.section)
      }
    } else if (last && "fields" in last && last.title === field.section) {
      last.fields.push(field)
    } else {
      const continues =
        field.section !== undefined &&
        headed.has(field.section) &&
        printed[at - 1]?.section === field.section

      if (field.section !== undefined) {
        headed.add(field.section)
      }

      parts.push({ title: field.section, fields: [field], continues })
    }
  }

  return parts
}

type Drawn = {
  names?: ReadonlyMap<string, string>
  // The documents it shows as previews.
  previews?: PreviewNames
  // What fills in the [bracketed] names of fixed text.
  fills?: Fills
}

// Each group with its title and the sections it is drawn as.
export function drawnGroupsOf(
  tool: ToolDefinition,
  values: JsonObject,
  { names = new Map(), previews, fills = {} }: Drawn = {}
): {
  title: string
  fields: Field[]
  // Whether it goes on in the box of an earlier one, so it has no heading.
  continues: boolean
  sections: Section[]
}[] {
  const groups = groupsOf(tool, values)
  const firstRun = groups.findIndex((group) => "fields" in group)

  return groups.map((group, index) => {
    if (!("fields" in group)) {
      return {
        title: group.label,
        fields: [group],
        continues: false,
        sections: ownSections(tool, group, values, names, fills, previews),
      }
    }

    const title =
      group.title ?? (index === firstRun ? "Details" : "More details")

    const continues = group.continues === true

    return {
      title,
      fields: group.fields,
      continues,
      sections: [
        {
          kind: "rows",
          title: continues ? "" : title,
          rows: group.fields.map((field) => ({
            label: fillText(field.label, fills),
            value: textOf(field, values[field.key], names, previews),
          })),
        },
      ],
    }
  })
}

// The sections of a tool's record, in the tool page's order and with its
// titles. `values` is what the page shows: the saved answers with the
// system's over them. `previews` names the documents it shows as previews.
// `fills` fills in the [bracketed] names of fixed text.
export function sectionsOf(
  tool: ToolDefinition,
  values: JsonObject,
  names: ReadonlyMap<string, string> = new Map(),
  previews?: PreviewNames,
  fills: Fills = {}
): Section[] {
  return drawnGroupsOf(tool, values, { names, previews, fills }).flatMap(
    ({ sections }) => sections
  )
}

const reference = z.string().catch("")

// The upload IDs a record's file fields and file cells hold, so their names
// can be read in one go.
export function uploadIdsOf(tool: ToolDefinition, values: JsonObject) {
  return tool.fields.flatMap((field) => {
    if (field.type === "fileLink") {
      return fileIdOf(reference.parse(values[field.key])) ?? []
    }

    if (field.type !== "table") {
      return []
    }

    const keys = field.columns
      .filter((column) => column.type === "fileLink")
      .map((column) => column.key)

    return tableRows
      .parse(values[field.key])
      .flatMap((each) =>
        keys.flatMap((key) => fileIdOf(reference.parse(each[key])) ?? [])
      )
  })
}

// How many columns the widest table prints, for an app that turns the page for a
// wide one. A concept grid prints its concepts three at a time (record-pdf.tsx),
// beside the row's number, its name and the remarks.
export function widestTable(sections: readonly Section[]): number {
  return Math.max(
    0,
    ...sections.map((section) => {
      switch (section.kind) {
        case "table": {
          return section.columns.length
        }

        case "conceptGrid": {
          return 3 + Math.min(CONCEPTS_ACROSS, section.concepts.length)
        }

        case "rows":
        case "cardTable":
        case "text":
        case "list":
        case "diagram":
        case "drawing": {
          return 0
        }
      }
    })
  )
}

export const CONCEPTS_ACROSS = 3
