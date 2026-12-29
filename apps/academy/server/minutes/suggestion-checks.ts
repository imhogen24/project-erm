import { isDeepStrictEqual } from "node:util"

import type { JsonObject } from "@imhogen/engine/db/schema"

import type { SuggestedCells } from "@/db/ai-lists"
import { itemPriorities } from "@/db/minutes-lists"
import type { AiSuggestion } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import type { LinkTarget } from "@/lib/minutes/record-link"
import { textIn } from "@/lib/minutes/rows"

import { itemTables } from "./minutes-values"
import type { AiAnswer, AiSuggested } from "./suggestion-schema"
import type { Material } from "./suggestion-text"

// What is left of the AI's answer once the app has looked at each suggestion. The AI is
// not trusted: what it says is only taken where the app can check it.

const MOST = 30

const LONGEST_TEXT = 1000

export type Checked = Pick<
  AiSuggestion,
  "tableKey" | "rowId" | "cells" | "held" | "quote"
>

type Known = Pick<Material, "written" | "personByKey"> & {
  // The minutes as the AI read them, and as they are now.
  read: JsonObject
  now: JsonObject
  targets: readonly LinkTarget[]
  // Every suggestion there ever was for these minutes.
  earlier: readonly Pick<
    AiSuggestion,
    "tableKey" | "rowId" | "cells" | "state"
  >[]
}

// Without what does not count when two texts are compared.
const plain = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase()

const sameWords = (one: string, other: string) => {
  const words = (text: string) => plain(text).replace(/ ?\.$/, "")

  return words(one) === words(other)
}

const isDay = (text: string) => {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(text) ? new Date(text) : undefined

  return (
    day !== undefined &&
    !Number.isNaN(day.getTime()) &&
    day.toISOString().startsWith(text)
  )
}

function linkOf(id: string, targets: Known["targets"]): string {
  const found = targets.filter(
    ({ name }) => plain(name).split(" · ").at(-1) === plain(id)
  )

  return found.length === 1 ? found[0]!.link : ""
}

type Table = (typeof itemTables)[number]

// What it gives each cell its table has, "" for nothing or for what cannot be checked.
function cellsOf(
  suggested: AiSuggested,
  { cells }: Table,
  { personByKey, targets, now }: Known
): SuggestedCells {
  const date = suggested.date?.trim() ?? ""

  const given = {
    statement: suggested.text?.trim() ?? "",
    reason: suggested.reason?.trim() ?? "",
    link: suggested.record ? linkOf(suggested.record, targets) : "",
    personId: personByKey.get(suggested.person?.trim() ?? "") ?? "",
    // Days compare as texts do. Minutes without a date have none before it.
    date: isDay(date) && date >= textIn(now, "date") ? date : "",
    priority:
      itemPriorities.find((each) => each === suggested.priority?.trim()) ?? "",
  }

  return Object.fromEntries(
    Object.entries(given).flatMap(([column, value]) => {
      const key = Object.entries(cells).find(([each]) => each === column)?.[1]

      return key === undefined || value === "" ? [] : [[key, value]]
    })
  )
}

function checkedOne(
  suggested: AiSuggested,
  known: Known,
  before: Known["earlier"]
): Checked | undefined {
  const table = itemTables.find((each) => each.table === suggested.table)!
  const quote = suggested.quote.trim()

  const isSaid =
    // One of only dashes or dots shows nothing.
    /[\p{L}\p{N}]/u.test(quote) &&
    known.written.some((text) => plain(text).includes(plain(quote)))

  const isTooLong = [suggested.text, suggested.reason, quote].some(
    (text) => (text?.trim().length ?? 0) > LONGEST_TEXT
  )

  if (!isSaid || isTooLong) {
    return undefined
  }

  const first = table.cells.statement
  const found = cellsOf(suggested, table, known)
  const rows = tableOf(known.now, table.table)

  const others = before.filter(
    ({ tableKey, state }) =>
      tableKey === table.table && (state === "pending" || state === "rejected")
  )

  if (suggested.row === null) {
    const words = found[first]

    const isThere =
      words !== undefined &&
      [...rows, ...others.map(({ cells }) => cells)].some((row) =>
        sameWords(textIn(row, first), words)
      )

    return words === undefined || isThere
      ? undefined
      : { tableKey: table.table, rowId: null, cells: found, held: {}, quote }
  }

  const rowId = suggested.row.trim()
  const isRow = (row: JsonObject) => textIn(row, "id") === rowId
  const present = rows.find(isRow)
  // The rows the AI was sent. One made since cannot be meant.
  const read = tableOf(known.read, table.table).find(isRow)

  if (rowId === "" || !present || !read) {
    return undefined
  }

  const cells = Object.fromEntries(
    Object.entries(found).filter(
      ([key, value]) => textIn(present, key) !== value
    )
  )

  const isKnown = others.some(
    (other) => other.rowId === rowId && isDeepStrictEqual(other.cells, cells)
  )

  if (Object.keys(cells).length === 0 || isKnown) {
    return undefined
  }

  return {
    tableKey: table.table,
    rowId,
    cells,
    held: Object.fromEntries(
      Object.keys(cells).map((key) => [key, textIn(read, key)])
    ),
    quote,
  }
}

export function checkedSuggestions(
  { suggestions }: AiAnswer,
  known: Known
): Checked[] {
  const kept: Checked[] = []

  for (const suggested of suggestions.slice(0, MOST)) {
    const checked = checkedOne(suggested, known, [
      ...known.earlier,
      // The same thing twice in one answer waits once.
      ...kept.map((each) => ({ ...each, state: "pending" as const })),
    ])

    if (checked) {
      kept.push(checked)
    }
  }

  return kept
}
