import { idOfOption } from "@imhogen/engine/fields/multi-pick"
import type { Column, TableField } from "@imhogen/engine/tools/define-tool"

// How wide a table's columns are when there is room: each column takes what
// its content needs. A serial number is narrow, a short answer takes less
// than a share, a choice, date or amount one share, short text one and a
// half, and long text the most. Narrow, the rows stack instead, so these
// never apply on a phone.
// `document` holds a document's name and its View or Upload button side by
// side. `action` is a column holding only a button, such as Remove. `date`
// is a date the person picks, as wide as its date picker at the least. `time`
// is a time the person types, as wide as its clock icon and "10:45 PM".
// `cards` holds cards side by side, such as P4.1a's options, and takes the
// most room. `canvas` holds one small canvas, such as P4.5b's organ
// structure, at least as wide as a card so its Open canvas fits.
export type ColumnKind =
  | "serial"
  | "short"
  | "standard"
  | "date"
  | "time"
  | "text"
  | "long"
  | "document"
  | "action"
  | "cards"
  | "canvas"

// Each column is at least as wide as its content needs: its one-line header,
// its longest word, a short answer whole. A date, a time, a document and cards keep
// a floor so the picker, the name beside its button and a card fit. When the
// columns need more than the table, it scrolls sideways (DataTable).
const tracks: Record<ColumnKind, string> = {
  serial: "max-content",
  short: "minmax(max-content,0.75fr)",
  standard: "minmax(min-content,1fr)",
  date: "minmax(11.5rem,1fr)",
  time: "minmax(11rem,0.75fr)",
  text: "minmax(min-content,1.5fr)",
  long: "minmax(min-content,2.5fr)",
  document: "minmax(12rem,2fr)",
  action: "3.5rem",
  cards: "minmax(14rem,6fr)",
  canvas: "minmax(14rem,2fr)",
}

// The grid-template-columns of a table, from what each column holds.
export function widthsOf(kinds: readonly ColumnKind[]) {
  return kinds.map((kind) => tracks[kind]).join(" ")
}

// A column the app numbers, or one named SN, holds only "2.1" and the like.
function isSerial(column: Column) {
  return (
    column.numbered !== undefined ||
    column.key === "sn" ||
    column.label.trim().toUpperCase() === "SN"
  )
}

export function kindOf(column: Column): ColumnKind {
  if (isSerial(column)) {
    return "serial"
  }

  switch (column.type) {
    // One used only for some choices, such as Up to, has room for the message
    // about it against the cell beside it.
    case "number":
      return column.usedWhen ? "standard" : "short"
    case "percentage":
    case "boolean":
      return "short"
    case "time":
      return column.systemFilled || column.inherited ? "short" : "time"
    case "date":
      return column.systemFilled || column.inherited ? "standard" : "date"
    // A pick of codes, such as P3a.1's operand Type (M, E, I, L), or of a kept
    // ID (`storesId`), shows only the code or ID in its cell, so it is a short
    // column.
    case "select":
      return (column.optionNames || column.storesId) && !column.multiple
        ? "short"
        : "standard"
    case "text":
      return column.isShort ? "short" : "text"
    case "longText":
    case "instruction":
    case "staticList":
    case "checklist":
      return "long"
    case "drawing":
      return "canvas"
    // A row's signature, such as D8.3's Technician Signature, holds who
    // signed, or its Sign button beside "Not signed yet", as a document
    // holds its name and View.
    case "pdfPreview":
    case "fileLink":
    case "signature":
      return "document"
    case "list":
      return "cards"
    default:
      return "standard"
  }
}

// A column of short text that the app fills with long values, such as D2.13's
// standard file names, is as wide as long text.
const longFixedText = 30

function kindIn(
  column: Column,
  fixedRows: readonly Record<string, string>[]
): ColumnKind {
  const kind = kindOf(column)

  const longest = Math.max(
    0,
    ...fixedRows.map((row) => row[column.key]?.length ?? 0)
  )

  return kind === "text" && longest > longFixedText ? "long" : kind
}

// A tool table on a wide screen: each column is never narrower than its
// kind needs, its header on one line, or its longest choice, and shares out
// what is left as before. When the columns do not fit, the table keeps its
// least width and scrolls sideways in its own box (TableEditor), instead
// of squeezing. Widths are in rem, worked out from character counts, so a
// header or a choice is never cut off.
const least: Record<ColumnKind, number> = {
  serial: 6,
  short: 7,
  standard: 11,
  date: 12,
  time: 11,
  text: 12,
  long: 16,
  document: 14,
  action: 3.5,
  cards: 30,
  canvas: 16,
}

// A row's comment button with a two-digit number, and the gap before it.
const commentButton = 4.5

// Three buttons of 3rem with a gap between them, and the room Remove has alone.
const moveAndRemove = 10

const share: Record<ColumnKind, number> = {
  serial: 0,
  short: 0.75,
  standard: 1,
  date: 1,
  time: 0.75,
  text: 1.5,
  long: 2.5,
  document: 2,
  action: 0,
  cards: 6,
  canvas: 2,
}

// About how wide a character of the header (0.875rem, semibold) and of a
// field's text (1rem) is, and what sits around them: the cell's padding,
// and a select's own padding and caret.
const sizes = {
  headerChar: 0.55,
  headerPadding: 2.25,
  fieldChar: 0.56,
  selectPadding: 5.5,
  widestChoice: 22,
  textPadding: 3.5,
  widestText: 18,
}

function choiceWidth(column: Column) {
  if (column.type !== "select" || column.multiple) {
    return 0
  }

  // A pick of codes or kept IDs shows only the code or ID, or "Choose" until
  // one is picked.
  const longest = column.optionNames
    ? Math.max("Choose".length, ...column.options.map((code) => code.length))
    : column.storesId
      ? Math.max(
          "Choose".length,
          ...column.options.map((option) => idOfOption(option).length)
        )
      : Math.max(0, ...column.options.map((option) => option.length))

  return Math.min(
    sizes.widestChoice,
    longest * sizes.fieldChar + sizes.selectPadding
  )
}

// The values a column opens with, such as P1.2's fixed life phases or
// P1.3's phases copied from P1.2, set its least width too, so a name with
// no space to break at, such as "Manufacturing/Fabrication", is never cut
// off or pushed into the next column. Typed text does not move the column.

function valueWidth(values: readonly string[]) {
  const longest = Math.max(0, ...values.map((value) => value.length))

  return Math.min(
    sizes.widestText,
    longest * sizes.fieldChar + sizes.textPadding
  )
}

function leastOf(
  column: Column,
  kind: ColumnKind,
  values: readonly string[] = []
) {
  if (kind === "action") {
    return least.action
  }

  return Math.max(
    least[kind],
    column.label.length * sizes.headerChar + sizes.headerPadding,
    choiceWidth(column),
    kind === "text" || kind === "standard" ? valueWidth(values) : 0
  )
}

const rem = (value: number) => `${Math.ceil(value * 4) / 4}rem`

export function tableLayout(
  columns: readonly Column[],
  fixedRows: readonly Record<string, string>[] = [],
  removable = false,
  values: Readonly<Record<string, readonly string[]>> = {},
  // The column that also holds each row's comment button.
  withButton?: string,
  // Move up and Move down are beside Remove.
  movable = false
) {
  const sized = columns.map((column) => {
    const kind = kindIn(column, fixedRows)

    return {
      kind,
      least:
        leastOf(column, kind, values[column.key]) +
        (column.key === withButton ? commentButton : 0),
    }
  })

  const tracks = sized.map(({ kind, least: width }) =>
    share[kind] === 0 ? rem(width) : `minmax(${rem(width)},${share[kind]}fr)`
  )

  const total = sized.reduce(
    (sum, each) => sum + Math.ceil(each.least * 4) / 4,
    0
  )

  const buttons = movable ? moveAndRemove : least.action

  return {
    columns: [...tracks, ...(removable ? [rem(buttons)] : [])].join(" "),
    least: rem(total + (removable ? buttons : 0)),
  }
}

// The least width of a cell nobody types in, whose text wraps: its longest word, or
// for text of any length enough to read it.
const leastRead: Partial<Record<ColumnKind, number>> = { long: 11 }

// Text this short, such as P1.1 or PL / DE, stays on one line.
const shortFixedText = 10

// Whether a read-only table uses the narrower wrapping layout (`readOnlyLayout`):
// only when it has fixed rows or opts in with `compactReadOnly`, and holds texts
// and choices alone.
export function usesReadOnlyLayout(
  field: Pick<
    TableField,
    "readOnly" | "fixedRows" | "systemFilled" | "compactReadOnly" | "columns"
  >
): boolean {
  return (
    field.readOnly === true &&
    (field.fixedRows !== undefined ||
      (field.systemFilled === true && field.compactReadOnly === true)) &&
    field.columns.every(({ type }) =>
      ["text", "longText", "select"].includes(type)
    )
  )
}

// The columns of a table with fixed rows that nobody types in, such as the brief on
// Academy's P1.4. Its text wraps, so the columns take less room than in a table with
// boxes to type in, and one that says how a row stands, such as Status, stays in view.
export function readOnlyLayout(
  columns: readonly Column[],
  fixedRows: readonly Record<string, string>[]
) {
  const sized = columns.map((column) => {
    const values = fixedRows.map((row) => row[column.key] ?? "")
    const longest = Math.max(0, ...values.map((value) => value.length))
    const kind = kindIn(column, fixedRows)

    const isShort = kind === "text" && longest > 0 && longest <= shortFixedText

    // The longest option, or the longest word of the text.
    const words =
      column.type === "select"
        ? column.options
        : isShort
          ? values
          : values.flatMap((value) => value.split(/\s+/))

    const width = Math.max(
      leastRead[kind] ?? 0,
      column.label.length * sizes.headerChar + sizes.headerPadding,
      Math.max(0, ...words.map((word) => word.length)) * sizes.fieldChar +
        sizes.headerPadding
    )

    const shownKind: ColumnKind = isShort ? "short" : kind

    return { kind: shownKind, width: Math.ceil(width * 4) / 4 }
  })

  return {
    columns: sized
      .map(({ kind, width }) =>
        share[kind] === 0
          ? rem(width)
          : `minmax(${rem(width)},${share[kind]}fr)`
      )
      .join(" "),
    least: rem(sized.reduce((sum, { width }) => sum + width, 0)),
  }
}
