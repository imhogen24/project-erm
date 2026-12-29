import type { JsonObject } from "@imhogen/engine/db/schema"

import type { SuggestedCells } from "@/db/ai-lists"
import { tableOf } from "@/lib/gate"

import { textIn } from "./rows"

// The suggestions of the AI for a draft, as the panel shows them. What the server does
// with them is in server/minutes/suggest-items.ts and decide-suggestion.ts.

export const LONGEST_TRANSCRIPT = 100_000

export const suggestionMessages = {
  tooLong: "The transcript is longer than 100,000 characters.",
  nothingWritten: "Write some notes or paste a transcript first.",
  notSaved: "Your latest changes are not saved yet.",
  nothingNew: "Nothing new was found.",
  onlyStudents: "Only a student on the project can do this.",
  final: "These minutes are final now.",
  rowChanged: "This row was changed since.",
  rowRemoved: "This row was removed.",
  // The only thing it would change is a person who left or a record that was removed.
  namesGone: "The person or record it names is gone.",
}

// A cell as it reads, with the label of the form's own table. `was` is only on a change.
export type ShownCell = { label: string; now: string; was?: string }

export type ShownSuggestion = {
  id: string
  // "New task", "Change to ACT-01".
  title: string
  // The row's first text, of a new row.
  about?: string
  cells: ShownCell[]
  quote: string
  table: string
  // Of a change, with what its cells held when the AI read them.
  rowId: string | null
  held: SuggestedCells
  namesGone: boolean
}

export type Fit = Pick<ShownSuggestion, "table" | "rowId" | "held">

// Why a suggestion does not fit the rows as they are now. The panel asks it of what is
// typed, and the server of what is saved.
export function whyNotFit(
  { table, rowId, held }: Fit,
  values: JsonObject
): string | undefined {
  if (rowId === null) {
    return undefined
  }

  const row = tableOf(values, table).find(
    (each) => textIn(each, "id") === rowId
  )

  if (!row) {
    return suggestionMessages.rowRemoved
  }

  return Object.entries(held).every(([cell, was]) => textIn(row, cell) === was)
    ? undefined
    : suggestionMessages.rowChanged
}

export const whyNotAccept = (
  suggestion: Fit & Pick<ShownSuggestion, "namesGone">,
  values: JsonObject
) =>
  whyNotFit(suggestion, values) ??
  (suggestion.namesGone ? suggestionMessages.namesGone : undefined)

// "2 AI suggestions are not used."
export const notUsed = (count: number) =>
  count === 1
    ? "1 AI suggestion is not used."
    : `${count} AI suggestions are not used.`

// What the browser sends to ask, and what it hears.
export const suggestionsPath = (minutesId: string) =>
  `/api/minutes/${minutesId}/suggestions`

export type AskedForSuggestions =
  | { status: "done"; count: number }
  | { status: "refused"; message: string; field?: "transcript" }

// What the server says once a suggestion was accepted or rejected.
export type DecideResult =
  { status: "saved" } | { status: "refused"; message: string }
