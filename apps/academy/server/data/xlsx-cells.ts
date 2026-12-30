// The cells of an Excel file as plain data, and how an answer becomes one. Pure
// functions: what writes the file is in screen-xlsx.ts.

// Whose a cell is, which gives its colour: what people fill in, what the app works out,
// and names and headings, which have none.
export type CellKind = "typed" | "worked" | "plain" | "head"

export type SheetCell = {
  kind: CellKind
  // None for an empty answer.
  value?: string | number | Date
  // How Excel shows a number or a date.
  format?: string
}

export type XlsxSheet = {
  name: string
  rows: SheetCell[][]
  // A table: its first row stays in view and has Excel's filter over this many rows.
  filtered?: number
}

const AMOUNT = '"GHS" #,##0.00'

const DAY = "d mmm yyyy"

export const DAY_AND_TIME = "d mmm yyyy hh:mm"

// What Excel takes in one cell, counted as it counts: in UTF-16 units.
const MOST_CHARACTERS = 32_767

const CUT = "… (cut, see the PDF)"

function textThatFits(text: string): string {
  if (text.length <= MOST_CHARACTERS) {
    return text
  }

  // Never half of a sign that takes two units, such as an emoji.
  return `${text
    .slice(0, MOST_CHARACTERS - CUT.length)
    .replace(/[\uD800-\uDBFF]$/, "")}${CUT}`
}

export const textCell = (kind: CellKind, text: string): SheetCell =>
  text === "" ? { kind } : { kind, value: textThatFits(text) }

// A number of more digits loses its last ones in Excel, so it stays a text.
const MOST_DIGITS = 15

const isExact = (digits: string) =>
  digits.replaceAll(/\D/g, "").length <= MOST_DIGITS

// An amount of money, by its type or by its header, such as Unit Cost (GHS).
const isAmount = (type: string, label: string) =>
  type === "currency" || label.endsWith("(GHS)")

const isNumeric = (type: string) =>
  ["number", "currency", "percentage"].includes(type)

// What somebody typed or picked. Only an answer of a number or a date is one: a text
// stays a text, whatever it looks like.
export function answerCell(
  kind: CellKind,
  { type, label }: { type: string; label: string },
  answer: string
): SheetCell {
  const text = answer.trim()

  if (
    isNumeric(type) &&
    /^-?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?$/i.test(text) &&
    isExact(text)
  ) {
    return {
      kind,
      value: Number(text),
      ...(isAmount(type, label)
        ? { format: AMOUNT }
        : type === "percentage"
          ? { format: 'General"%"' }
          : {}),
    }
  }

  if (type === "date" && /^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const day = new Date(`${text}T00:00:00Z`)

    // Excel's calendar starts in 1900, and only from March on does it count right.
    if (!Number.isNaN(day.getTime()) && text >= "1900-03-01") {
      return { kind, value: day, format: DAY }
    }
  }

  return textCell(kind, answer)
}

// "57.6 kg", "GHS 4,125", "72.2%", "+1.5" and "18": one number as the app writes it, with
// at most one unit after it. An ID, a date or a count such as "4 of 5" is none.
const SHOWN =
  /^(GHS )?([+-]?)(0|[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+)(?:\.(\d+))?(%| ?(?:%|[\p{L}°µ][\p{L}°µ²³/·]{0,11}))?$/u

// What the app worked out, which it holds in the words the screen shows. A number among
// them is one in Excel too, shown with the same decimals and unit.
export function workedCell(
  field: { type: string; label: string },
  shown: string
): SheetCell {
  const kind = "worked"

  if (field.type === "date") {
    return answerCell(kind, field, shown)
  }

  const [found, money, sign, whole = "", part = "", unit = ""] =
    SHOWN.exec(shown.trim()) ?? []

  if (found === undefined || !isExact(`${whole}${part}`)) {
    return isNumeric(field.type)
      ? answerCell(kind, field, shown)
      : textCell(kind, shown)
  }

  const value = Number(`${sign}${whole.replaceAll(",", "")}.${part || "0"}`)

  if (money || isAmount(field.type, field.label)) {
    return { kind, value, format: AMOUNT }
  }

  const digits = `${whole.includes(",") ? "#,##0" : "0"}${
    part ? `.${"0".repeat(part.length)}` : ""
  }${unit && `"${unit}"`}`

  return {
    kind,
    value,
    ...(sign === "+"
      ? { format: `+${digits}` }
      : digits !== "0" && { format: digits }),
  }
}

const LONGEST_NAME = 31

const fitted = (name: string, room: number) => name.slice(0, room).trim()

// The name of a sheet, after the title of what is on it. Excel takes no two alike,
// whatever the case, no apostrophe at an end, and keeps History for itself.
export function sheetNameOf(title: string, taken: readonly string[]): string {
  const plain = title
    .replaceAll(/[[\]:*?/\\]/g, " ")
    .replaceAll(/[\p{Cc}\s]+/gu, " ")
    .replaceAll(/^[' ]+|[' ]+$/g, "")

  const name = fitted(plain, LONGEST_NAME).replace(/'+$/, "") || "Table"
  const used = new Set(["history", ...taken.map((each) => each.toLowerCase())])

  if (!used.has(name.toLowerCase())) {
    return name
  }

  for (let count = 2; ; count += 1) {
    const end = ` (${count})`
    const next = `${fitted(name, LONGEST_NAME - end.length)}${end}`

    if (!used.has(next.toLowerCase())) {
      return next
    }
  }
}
