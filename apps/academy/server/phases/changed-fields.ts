import { getApp } from "@imhogen/engine/app-definition"
import type { JsonObject, JsonValue } from "@imhogen/engine/db/schema"
import { isKept } from "@imhogen/engine/fields/kept-ids"
import { moneyText } from "@imhogen/engine/fields/money"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import type { Reader } from "@imhogen/engine/permissions"
import { readPayload } from "@imhogen/engine/records/inherited"
import type { ToolRecord } from "@imhogen/engine/records/record"
import type { Column, Field } from "@imhogen/engine/tools/define-tool"
import { getTool } from "@imhogen/engine/tools/registry"
import { isDeepStrictEqual } from "node:util"
import { z } from "zod"

import { keptRecordsOf } from "./kept-versions"

// The answers of a phase's screens, by the screen's ID.
export type PhaseAnswers = ReadonlyMap<string, JsonObject>

// The answers a kept version holds.
export const keptAnswers = async (
  database: Reader,
  versionId: string
): Promise<PhaseAnswers> =>
  new Map(
    (await keptRecordsOf(database, versionId)).map(({ toolId, payload }) => [
      toolId,
      payload,
    ])
  )

// The answers these records show now. A draft takes the values it copies from
// another screen as they are there now.
export async function answersNow(
  database: Reader,
  records: readonly ToolRecord[]
): Promise<PhaseAnswers> {
  const answers = new Map<string, JsonObject>()

  for (const record of records) {
    answers.set(record.toolId, await readPayload(database, record))
  }

  return answers
}

type TableField = Extract<Field, { type: "table" }>

// The columns of a table the app fills in from the row itself, by their keys. They
// differ only when another cell of the row does. An ID that stays with its row is
// none of them: a row taken away and typed again has another.
const workedOut = ({ columns }: TableField): string[] =>
  columns.flatMap((column) =>
    ("computed" in column && column.computed) ||
    ("numbered" in column && column.numbered && !isKept(column))
      ? [column.key]
      : []
  )

const jsonRows = z.array(z.json())

const jsonObject = z.record(z.string(), z.json())

// A value without what makes no difference to a reader: an answer left empty, which
// may be missing or stored as nothing, a row with nothing in it, and a number stored
// as text. Undefined when nothing is left.
export function plain(
  value: JsonValue | undefined,
  leftOut: ReadonlySet<string> = new Set()
): JsonValue | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined
  }

  const rows = jsonRows.safeParse(value)

  if (rows.success) {
    const shown = rows.data.flatMap((each) => {
      const row = plain(each, leftOut)

      return row === undefined ? [] : [row]
    })

    return shown.length > 0 ? shown : undefined
  }

  const object = jsonObject.safeParse(value)

  if (object.success) {
    const shown = Object.entries(object.data).flatMap(([key, each]) => {
      const answer = leftOut.has(key) ? undefined : plain(each, leftOut)

      return answer === undefined ? [] : [[key, answer] as const]
    })

    return shown.length > 0 ? Object.fromEntries(shown) : undefined
  }

  // Yes, No, a number or a text.
  return String(value)
}

// A table's rows as `plain` has them, without the cells the screen fixes. A row of a
// table with fixed rows stands for its place, so an empty one counts there: an
// answer that moved to another row is a change.
function plainRows(
  field: TableField,
  value: JsonValue | undefined
): JsonValue | undefined {
  const fixedRows = field.fixedRows ?? []

  const rows = jsonRows
    .catch([])
    .parse(value)
    .map((row, index) =>
      plain(
        row,
        new Set([...workedOut(field), ...Object.keys(fixedRows[index] ?? {})])
      )
    )

  const last = rows.findLastIndex((row) => row !== undefined)

  return rows
    .slice(0, last + 1)
    .flatMap((row, index) =>
      row !== undefined ? [row] : index < fixedRows.length ? [{}] : []
    )
}

const shownOf = (field: Field, value: JsonValue | undefined) =>
  field.type === "table" ? plainRows(field, value) : plain(value)

function differs(field: Field, before: JsonObject, after: JsonObject) {
  const [old, now] = [before[field.key], after[field.key]]

  // What only the app uses, such as the highest ID given.
  if (field.hidden) {
    return false
  }

  // The app fills some fields only as a record is submitted, so a draft that
  // misses one has not changed it.
  if (
    field.type === "signature" ||
    ("systemFilled" in field &&
      field.systemFilled &&
      (old === undefined || now === undefined))
  ) {
    return false
  }

  return !isDeepStrictEqual(shownOf(field, old), shownOf(field, now))
}

// Which fields of a phase's screens differ between two versions of its answers, by
// the screen's ID, in the order of the screen. A table counts as one field. A screen
// in only one of the two differs in every field it holds.
export const differingFields = (
  before: PhaseAnswers,
  after: PhaseAnswers
): ReadonlyMap<string, Field[]> =>
  new Map(
    [...new Set([...before.keys(), ...after.keys()])].map((toolId) => [
      toolId,
      (getTool(toolId)?.fields ?? []).filter((field) =>
        differs(field, before.get(toolId) ?? {}, after.get(toolId) ?? {})
      ),
    ])
  )

// The same as their labels.
export const changedFields = (
  before: PhaseAnswers,
  after: PhaseAnswers
): ReadonlyMap<string, string[]> =>
  new Map(
    [...differingFields(before, after)].map(([toolId, fields]) => [
      toolId,
      fields.map(({ label }) => label),
    ])
  )

// The types that hold one value, which people can read beside another.
const singleTypes: readonly (Field | Column)["type"][] = [
  "text",
  "longText",
  "email",
  "number",
  "currency",
  "percentage",
  "date",
  "time",
  "select",
  "boolean",
]

const singleAnswer = z
  .union([
    z.boolean().transform((isYes) => (isYes ? "Yes" : "No")),
    z.number().transform(String),
    z.string().trim(),
  ])
  .catch("")

// What a field or a cell with one value says, as people read it, "" for no answer. Undefined
// for a table, a drawing or a file.
export function shownAnswer(
  { type }: Pick<Field | Column, "type">,
  value: JsonValue | undefined
): string | undefined {
  if (!singleTypes.includes(type)) {
    return undefined
  }

  const text = singleAnswer.parse(value)

  if (text === "") {
    return ""
  }

  switch (type) {
    case "date":
      return shownDay(text)
    case "currency":
      return moneyText(Number(text), getApp().currency)
    case "percentage":
      return `${text} %`
    default:
      return text
  }
}
