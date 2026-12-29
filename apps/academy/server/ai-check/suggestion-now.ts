import type { JsonObject, JsonValue } from "@imhogen/engine/db/schema"
import { namedRows, rowKeyColumn } from "@imhogen/engine/fields/comment-rows"
import { picksOf } from "@imhogen/engine/fields/multi-pick"
import { cellLabel, isUsed } from "@imhogen/engine/fields/used-cells"
import type { Column, Field } from "@imhogen/engine/tools/define-tool"
import { getTool } from "@imhogen/engine/tools/registry"

import type { AiSuggestion } from "@/db/schema"
import {
  screenCheckMessages as messages,
  secondRowKey,
  type AppFinding,
  type RowLinkSource,
  type SentAnswers,
  type StoredScreenChange,
} from "@/lib/ai-check"
import type { ResolvedScreenAiCheck } from "@/lib/ai-checks"
import { tableOf } from "@/lib/gate"
import { shownAnswer } from "@/server/phases/changed-fields"

import { parseNamed, targetRowIdsOf } from "./checks"
import { snapshotOfScreen, type ScreenInput } from "./material"

// What a suggestion that waits comes to on the screen as it is now. Pure, and knows no
// workbook: the box, the accept and the dismissal all ask it.

export type ScreenNow = {
  screen: ScreenInput
  sent: SentAnswers
  findings: readonly AppFinding[]
  resolved: ResolvedScreenAiCheck
}

export function screenNow(
  resolved: ResolvedScreenAiCheck,
  read: { screen: ScreenInput; otherScreens: Record<string, ScreenInput> }
): ScreenNow {
  const { sent } = snapshotOfScreen({ ...read, rule: resolved.rule })

  return {
    screen: read.screen,
    sent,
    findings: resolved.rule.appFindings?.(sent) ?? [],
    resolved,
  }
}

type TableField = Extract<Field, { type: "table" }>

const fieldOf = ({ screen }: ScreenNow, key: string) =>
  screen.tool.fields.find((field) => field.key === key)

const tableIn = (now: ScreenNow, key: string): TableField | undefined => {
  const field = fieldOf(now, key)

  return field?.type === "table" ? field : undefined
}

// A row of a table by what it is known by, with its place.
export function rowIn(
  field: TableField,
  values: JsonObject,
  key: string
): { row: JsonObject; index: number } | undefined {
  const rows = tableOf(values, field.key)
  const index = namedRows(field, rows).findIndex((named) => named?.key === key)

  return index === -1 ? undefined : { row: rows[index]!, index }
}

const columnOf = (field: TableField, key: string) =>
  field.columns.find((column) => column.key === key)

const textOf = (
  each: Pick<Field | Column, "type">,
  value: JsonValue | undefined
) => (shownAnswer(each, value) ?? "").trim()

// What a cell says now, or undefined for one its row does not use any more.
const cellText = (field: TableField, key: string, row: JsonObject) => {
  const column = columnOf(field, key)

  if (!column || !isUsed(column, row)) {
    return undefined
  }

  return key === rowKeyColumn(field) ? "" : textOf(column, row[key])
}

type Waiting = Pick<
  AiSuggestion,
  "tableKey" | "rowId" | "secondRowId" | "held" | "cells"
>

const second = secondRowKey("")

const secondCell = (key: string) =>
  key.startsWith(second) ? key.slice(second.length) : undefined

// Why a suggestion no longer fits the screen: a row of it is gone, or a cell it is about
// holds something else than when the AI read it.
function whyNotFit(
  { tableKey, rowId, secondRowId, held }: Waiting,
  now: ScreenNow
): string | undefined {
  const { values } = now.screen

  if (tableKey === "") {
    return Object.entries(held).every(([key, was]) => {
      const field = fieldOf(now, key)

      return field && textOf(field, values[key]) === was
    })
      ? undefined
      : messages.answerChanged
  }

  const field = tableIn(now, tableKey)
  const row = field && rowId !== null && rowIn(field, values, rowId)

  const other =
    field && secondRowId !== null && rowIn(field, values, secondRowId)

  if (!field || !row || (secondRowId !== null && !other)) {
    return messages.rowRemoved
  }

  const isAsHeld = Object.entries(held).every(([key, was]) => {
    const ofSecond = secondCell(key)

    // The ID of a row never changes, and is no answer.
    if ((ofSecond ?? key) === rowKeyColumn(field)) {
      return true
    }

    return ofSecond === undefined
      ? cellText(field, key, row.row) === was
      : other && cellText(field, ofSecond, other.row) === was
  })

  return isAsHeld ? undefined : messages.rowChanged
}

const linksOf = (
  { resolved: { rule } }: ScreenNow,
  tableKey: string,
  cell: string
): readonly RowLinkSource[] | undefined =>
  (tableKey === "" ? rule.fields : rule.tables?.[tableKey])?.rowLinks?.[cell]

// Whether each row the new values name is still there.
const namesRowsThere = ({ tableKey, cells }: Waiting, now: ScreenNow) =>
  Object.entries(cells).every(([cell, value]) => {
    const links = linksOf(now, tableKey, cell)

    if (!links) {
      return true
    }

    const { ids, multiple } = targetRowIdsOf(links, now.sent)

    return (multiple ? picksOf(value) : [value]).every((id) => ids.has(id))
  })

// Why a change cannot be accepted any more.
export const whyNotAccept = (suggestion: Waiting, now: ScreenNow) =>
  whyNotFit(suggestion, now) ??
  (namesRowsThere(suggestion, now) ? undefined : messages.linkGone)

// What a note of the app is about, such as the requirements nothing comes from. One note
// has one.
const findingKeyOf = ({ held }: Pick<AiSuggestion, "held">) =>
  Object.keys(held)[0] ?? ""

type Found = Pick<
  AiSuggestion,
  "source" | "kind" | "tableKey" | "held" | "warningKey"
>

export const isSameFinding = (one: Found, other: Found) =>
  one.source === "app" &&
  other.source === "app" &&
  one.warningKey === null &&
  other.warningKey === null &&
  one.kind === other.kind &&
  one.tableKey === other.tableKey &&
  findingKeyOf(one) === findingKeyOf(other)

// What the app finds now of what a note of its own says.
export const findingNow = (
  suggestion: Found,
  { findings }: Pick<ScreenNow, "findings">
): AppFinding | undefined =>
  findings.find(
    ({ kind, tableKey, findingKey, named }) =>
      kind === suggestion.kind &&
      tableKey === suggestion.tableKey &&
      findingKey === findingKeyOf(suggestion) &&
      named.length > 0
  )

// Whether the app names something now that the note did not when it was stored.
export function namesMore(suggestion: Found, finding: AppFinding): boolean {
  const known = new Set(parseNamed(suggestion.held[findingKeyOf(suggestion)]))

  return finding.named.some((item) => !known.has(item))
}

// The new values of a change, each with its name and the present one.
function cellsNow(
  { tableKey, rowId, cells }: Waiting,
  now: ScreenNow
): StoredScreenChange["cells"] {
  const { values } = now.screen
  const field = tableIn(now, tableKey)
  const found = field && rowId !== null && rowIn(field, values, rowId)

  return Object.entries(cells).map(([key, value]) => {
    if (tableKey === "") {
      const own = fieldOf(now, key)

      return {
        label: own?.label ?? key,
        now: value,
        was: own ? textOf(own, values[key]) : "",
      }
    }

    const column = field && columnOf(field, key)

    return {
      label: column ? cellLabel(column, (found && found.row) || {}) : key,
      now: value,
      was: (field && found && cellText(field, key, found.row)) || "",
    }
  })
}

// What a suggestion says now, or undefined for a note that has nothing to say any more:
// its cell was changed, its row was removed, or the app finds nothing now.
export function saidNow(
  suggestion: AiSuggestion,
  now: ScreenNow
): Pick<StoredScreenChange, "cells" | "why" | "stop"> | undefined {
  const why = suggestion.reason ?? ""

  if (suggestion.source === "app") {
    const finding = findingNow(suggestion, now)

    return finding && { cells: [], why: finding.reason }
  }

  if (suggestion.mode === "note") {
    return whyNotFit(suggestion, now) === undefined
      ? { cells: [], why }
      : undefined
  }

  const stop = whyNotAccept(suggestion, now)

  return {
    cells: cellsNow(suggestion, now),
    why,
    ...(stop !== undefined && { stop }),
  }
}

// The app says a thing once, also when two checks stored it: the last one counts.
export const withoutRepeats = (
  waiting: readonly AiSuggestion[]
): AiSuggestion[] =>
  waiting.filter(
    (each, index) =>
      !waiting.slice(index + 1).some((later) => isSameFinding(each, later))
  )

// The value of an answer as a record holds it, for one a suggestion gives as text.
function storedValue(
  { type }: Pick<Field | Column, "type">,
  text: string
): JsonValue {
  if (type === "boolean") {
    return text === "Yes" ? true : text === "No" ? false : text
  }

  if (type !== "number" && type !== "currency" && type !== "percentage") {
    return text
  }

  const number = Number(text.replace(/,/g, "").replace(/\s*%$/, ""))

  // What is no number stays, and the save says so.
  return Number.isFinite(number) ? number : text
}

// The answers of a record with the new values of a change in them, as a save sends them:
// without what the app fills in itself. The change must still fit (`whyNotAccept`).
export function withAccepted(
  payload: JsonObject,
  { tableKey, rowId, cells }: Waiting,
  now: ScreenNow
): JsonObject {
  const { tool, values } = now.screen

  // The form of the screen sends none of these either. The tool as it is shown leaves out
  // what is hidden, such as the last number given.
  const ofApp = new Set(
    (getTool(tool.id) ?? tool).fields.flatMap((field) =>
      field.hidden ||
      field.inherited ||
      field.systemFilled ||
      (field.type === "table" && field.readOnly)
        ? [field.key]
        : []
    )
  )

  const sent = Object.fromEntries(
    Object.entries(payload).filter(([key]) => !ofApp.has(key))
  )

  if (tableKey === "") {
    return {
      ...sent,
      ...Object.fromEntries(
        Object.entries(cells).map(([key, value]) => {
          const field = fieldOf(now, key)

          return [key, field ? storedValue(field, value) : value]
        })
      ),
    }
  }

  const field = tableIn(now, tableKey)!

  // A row that follows another screen may be there with nothing of it saved yet.
  const from = rowIn(field, payload, rowId!) ? payload : values
  const { index } = rowIn(field, from, rowId!)!

  return {
    ...sent,
    [tableKey]: tableOf(from, tableKey).map((row, place) =>
      place === index
        ? {
            ...row,
            ...Object.fromEntries(
              Object.entries(cells).map(([key, value]) => {
                const column = columnOf(field, key)

                return [key, column ? storedValue(column, value) : value]
              })
            ),
          }
        : row
    ),
  }
}
