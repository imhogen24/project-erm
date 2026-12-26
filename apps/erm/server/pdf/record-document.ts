import { shownFields } from "@imhogen/engine/fields/skippable"
import { z } from "zod"

import type { JsonObject, JsonValue, ServiceTrack } from "@/db/schema"
import {
  amountOf,
  countsDays,
  daysText,
} from "@imhogen/engine/fields/computed-columns"
import { drawingOf, type Drawing } from "@imhogen/ui/lib/diagrams"
import { drawingOfValue } from "@imhogen/engine/fields/drawing-value"
import { drawingOfSignature } from "@imhogen/engine/fields/on-site-signature"
import { fileIdOf } from "@imhogen/engine/fields/file-reference"
import {
  fixedValue,
  rowNumber,
  startingFixedRows,
} from "@imhogen/engine/fields/fixed-rows"
import {
  itemLabel,
  listItems,
  textPartOf,
  type ListColumn,
} from "@imhogen/engine/fields/list-cell"
import {
  conceptGridOf,
  conceptNameAt,
} from "@imhogen/engine/fields/concept-grid"
import {
  bandOf,
  groupBelieves,
  groupTitle,
  groupTotal,
  scoreGridOf,
  shownScore,
} from "@imhogen/engine/fields/score-grid"
import { fillText, type Fills } from "@imhogen/engine/tools/placeholders"
import { idOfOption, picksOf } from "@imhogen/engine/fields/multi-pick"
import { shownSource, sourceName } from "@/server/pdf/preview-source"
import { rowPreviewsOf } from "@imhogen/engine/fields/pdf-preview"
import type {
  Column,
  Field,
  TableField,
  ToolDefinition,
} from "@imhogen/engine/tools/define-tool"

// What an empty answer shows.
export const EMPTY = "—"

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
      total?: string[]
      // Whether each column sets the first word of its cells in bold, such
      // as P3b.1's function names; left out when none does.
      boldFirstWord?: boolean[]
      // How each column colours its options, such as D6.5.4's Pass in
      // green and Fail in red; left out when none does.
      tones?: (Record<string, "good" | "bad"> | undefined)[]
      // The pictures of a picture column, such as D6.5.2a's components:
      // each its cell, by row and column, and its upload ID, drawn as a
      // thumbnail in place of the file's name. `png` is its bytes once read
      // and `jpg` says they are a JPG (recordContent in record-pdf.tsx).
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
  // read for drawing (recordContent in server/pdf/record-pdf.tsx).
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

function ghs(total: number) {
  return `GHS ${money.format(total)}`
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

// An answer that holds text, a number or a yes or no, by the type of its
// field or column.
function plainText(
  cell: Field | Column,
  text: string,
  names: ReadonlyMap<string, string>
) {
  switch (cell.type) {
    case "boolean": {
      return text === "true" ? "Yes" : "No"
    }

    case "currency": {
      const parsed = amount.safeParse(text)

      return parsed.success ? ghs(parsed.data) : text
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

    default: {
      return text
    }
  }
}

// One answer as text, by the type of the field or column that holds it.
// `track` is the project's, so a PDF preview names the tool it shows there.
// `inRow` is true for a table's cell.
export function textOf(
  cell: Field | Column,
  answer: Answer,
  names: ReadonlyMap<string, string> = new Map(),
  track?: ServiceTrack,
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
      return "source" in cell ? sourceName(cell.source, track) : EMPTY
    }

    case "table": {
      return EMPTY
    }

    default: {
      const text = scalar.safeParse(answer)

      if (!text.success || text.data === "") {
        return EMPTY
      }

      if (cell.type === "select" && "multiple" in cell && cell.multiple) {
        const picks = picksOf(text.data)

        if (picks.length === 0) {
          return EMPTY
        }

        return picks
          .map((pick) => {
            const option = cell.options.find(
              (each) => idOfOption(each) === pick
            )

            return option ?? pick
          })
          .join(", ")
      }

      return plainText(cell, text.data, names)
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

  if (saved.length > 0 || !field.prefilledRows) {
    return saved
  }

  const first = field.columns[0]!.key

  return field.prefilledRows.map((label) => ({ [first]: label }))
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
      return ghs(sum)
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
  track?: ServiceTrack
) {
  const numbered = rowNumber(column, index, row)

  if (numbered !== undefined) {
    return numbered
  }

  const fixed = fixedValue(field, index, column.key)

  // A row's PDF preview is named, as a preview field is, in a preview
  // column or in place of another column's input (rowPreviews). A row the
  // app fills names it itself, such as D9.7's "D9.3 · Run 2".
  if (column.type === "pdfPreview") {
    const named = scalar.safeParse(row[column.key])

    return fixed !== undefined
      ? sourceName({ tool: fixed }, track)
      : named.success && named.data !== ""
        ? named.data
        : EMPTY
  }

  // Several previews are named one after another, a later one only where
  // the project's track has it, such as D10.3's brief and Pr-Set.
  const previewed = rowPreviewsOf(column.rowPreviews?.[index]).filter(
    (tool, place) =>
      place === 0 || !track || shownSource({ tool }, track) !== undefined
  )

  if (previewed.length > 0) {
    return previewed.map((tool) => sourceName({ tool }, track)).join(", ")
  }

  return fixed === undefined
    ? textOf(column, row[column.key], names, undefined, true)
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
  track?: ServiceTrack
): Section {
  const at = field.columns.indexOf(list)

  return {
    kind: "cardTable",
    title: field.label,
    cardsTitle: list.label,
    rows: rowsOf(field, answer).map((each, index) => ({
      heading: field.columns.slice(0, at).map((column) => ({
        text: cellText(field, column, each, index, names, fills, track),
        bold: column.emphasis === "firstWord",
      })),
      cards: cardsOf(field, list, each, index),
      notes: field.columns
        .slice(at + 1)
        .filter((column) => column.type !== "list")
        .map((column) => ({
          label: column.label,
          value: cellText(field, column, each, index, names, fills, track),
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
  track?: ServiceTrack
): Section[] {
  return rowsOf(field, answer).flatMap((row, index) => {
    const heading =
      cellText(field, field.columns[0]!, row, index, names, fills, track) ||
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
      const value = cellText(field, column, row, index, names, fills, track)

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
  track?: ServiceTrack
): Section {
  const list = field.columns.find(
    (column): column is ListColumn => column.type === "list"
  )

  if (list) {
    return cardTableSection(field, list, answer, names, fills, track)
  }

  const rows = rowsOf(field, answer)

  const section: Section = {
    kind: "table",
    title: field.label,
    columns: field.columns.map((column) => column.label),
    rows: rows.map((each, index) =>
      field.columns.map((column) =>
        cellText(field, column, each, index, names, fills, track)
      )
    ),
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

  const tones = field.columns.map((column) =>
    "tones" in column ? column.tones : undefined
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

// A run of plain fields shares one box, as on the tool page; a table, a
// checklist, a signature and the blocks that are only shown get their own.
const groupTypes = new Set([
  "table",
  "checklist",
  "signature",
  "instruction",
  "staticList",
  "diagram",
  "drawing",
  "conceptGrid",
  "scoreGrid",
])

// A run of fields of one section. One that `continues` its section after a
// signature or a table in it, such as D11.3's Date after the Client Rep
// Signature, prints no second heading, once an earlier run printed it.
type Run = { title?: string; fields: Field[]; continues?: boolean }

function groupSection(
  field: Field,
  answer: Answer,
  names: ReadonlyMap<string, string>,
  fills: Fills,
  track?: ServiceTrack
): Section {
  switch (field.type) {
    case "table": {
      return tableSection(field, answer, names, fills, track)
    }

    case "conceptGrid": {
      return conceptGridSection(field, answer)
    }

    case "checklist": {
      const answers = flags.parse(answer)

      return {
        kind: "table",
        title: field.label,
        columns: ["Item", "Done"],
        rows: field.items.map((item) => [item, answers[item] ? "Yes" : "No"]),
      }
    }

    case "staticList": {
      return { kind: "list", title: field.label, items: field.items }
    }

    default: {
      return {
        kind: "text",
        title: field.label,
        text: textOf(field, answer, names),
      }
    }
  }
}

// The sections of a tool's record, in the tool page's order and with its
// titles. `values` is what the page shows: the saved answers with the
// system's over them. `track` is the project's service track. `fills` fills
// in the [bracketed] names of fixed text.
export function sectionsOf(
  tool: ToolDefinition,
  values: JsonObject,
  names: ReadonlyMap<string, string> = new Map(),
  track?: ServiceTrack,
  fills: Fills = {}
): Section[] {
  const parts: (Run | Field)[] = []

  // A skipped step's fields, such as P4.4a's canvas marked Not required, are
  // left out, and so are the switch and the reason of one not skipped.
  // Some reference previews are shown on screen but not repeated in the PDF.
  const skip = tool.skippable

  const printed = shownFields(tool, values).filter(
    (field) =>
      !(field.type === "pdfPreview" && field.showInPdf === false) &&
      !(field.key === skip?.switch && values[field.key] !== true)
  )

  // The sections whose heading has printed. A section that starts with a
  // signature, such as D11.4's 3.0, takes its heading on its first run.
  const headed = new Set<string>()

  for (const [at, field] of printed.entries()) {
    const last = parts.at(-1)

    if (groupTypes.has(field.type)) {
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

  const firstRun = parts.findIndex((part) => "fields" in part)

  return parts.flatMap((part, index): Section | Section[] => {
    if (!("fields" in part) && part.type === "scoreGrid") {
      return scoreGridSections(part, values[part.key])
    }

    if (!("fields" in part) && part.type === "drawing") {
      const image = drawingOfValue(values[part.key])?.image

      return {
        kind: "drawing",
        title: part.label,
        image: image ? fileIdOf(image) : undefined,
      }
    }

    if (
      !("fields" in part) &&
      part.type === "table" &&
      part.columns.some((column) => column.type === "drawing")
    ) {
      return drawingTableSections(part, values[part.key], names, fills, track)
    }

    if (!("fields" in part) && part.type === "diagram") {
      return {
        kind: "diagram",
        title: part.label,
        drawing: drawingOf(tool.fields, part, values),
      }
    }

    // A signature drawn on site, such as D11.1's driver's, prints its
    // drawing small under who signed.
    const drawing =
      !("fields" in part) && part.type === "signature"
        ? drawingOfSignature(values[part.key])
        : undefined

    const image = drawing ? fileIdOf(drawing) : undefined

    if (!("fields" in part) && image) {
      return [
        groupSection(part, values[part.key], names, fills, track),
        { kind: "drawing", title: "", image, signature: true },
      ]
    }

    // A table signed on site row by row, such as D11.3's operators, prints
    // each row's drawing small after the table, under whose it is.
    if (
      !("fields" in part) &&
      part.type === "table" &&
      part.columns.some(
        (column) => column.type === "signature" && column.onSite
      )
    ) {
      return [
        groupSection(part, values[part.key], names, fills, track),
        ...drawnRowSignatures(part, values[part.key]),
      ]
    }

    if (!("fields" in part)) {
      return groupSection(part, values[part.key], names, fills, track)
    }

    return {
      kind: "rows",
      title: part.continues
        ? ""
        : (part.title ?? (index === firstRun ? "Details" : "More details")),
      rows: part.fields.map((field) => ({
        label: fillText(field.label, fills),
        value: textOf(field, values[field.key], names, track),
      })),
    }
  })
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

const liveTable = z.array(row)

// What a tool's live sums add over the saved answers: a field's value by its
// key, and a table's system cells row by row.
export function withLive(values: JsonObject, live: JsonObject | undefined) {
  if (!live) {
    return values
  }

  const merged: JsonObject = { ...values }

  for (const [key, value] of Object.entries(live)) {
    const sums = liveTable.safeParse(value)
    const saved = liveTable.safeParse(values[key])

    if (sums.success && saved.success) {
      merged[key] = saved.data.map((each, index) => ({
        ...each,
        ...sums.data[index],
      }))
    } else if (value !== "" && value !== null) {
      merged[key] = value
    }
  }

  return merged
}
