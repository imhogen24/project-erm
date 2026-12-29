import type { JsonObject } from "@imhogen/engine/db/schema"

import type { AiSuggestionSort, SuggestedCells } from "@/db/ai-lists"

import type { ScreenAiAnswer } from "./schema"

// Generic contract for workbook screen AI rules. The shared engine reads only this
// interface and knows nothing about any specific workbook.

export type SendSpec =
  { table: string; columns: readonly string[] } | { field: string }

export type AlsoReadSpec = {
  toolId: string
  send: readonly SendSpec[]
}

export type ChangeableCell = {
  table: string
  column: string
}

export type ListAdditionTarget = {
  target: "list"
  table: string
  column: string
  // The text part key of each list item (e.g. "solution").
  part: string
  // Columns of the row kept in `held` so changes invalidate the addition.
  trackColumns: readonly string[]
}

export type TableAdditionTarget = {
  target: "table"
  table: string
  // Allowed columns an addition may fill. Any other column returned by AI is dropped.
  columns: readonly string[]
  // Primary column used for duplicate checking.
  firstColumn: string
  // Optional parent reference column whose parent rows' names are tracked in `held`.
  trackParents?: {
    column: string
    parentTable: string
    parentNameColumn: string
  }
}

export type AdditionTarget = ListAdditionTarget | TableAdditionTarget

export type KindSpec = {
  label: string
  fallbackWhy: string
  allowedSorts: readonly AiSuggestionSort[]
  // When true, an AI "change" of this kind is turned into a note without its value.
  downgradeChangeToNote?: boolean
}

export type SentTableRow = {
  id: string
  cells: Readonly<Record<string, string>>
  // For list columns: item text values (without their letters!).
  listItems: Readonly<Record<string, readonly string[]>>
}

export type SentMaterial = {
  // Formatted text sent to the AI.
  text: string
  // Every student-written string that may be quoted verbatim (excludes option letters,
  // headers, IDs, weights and excluded columns).
  written: readonly string[]
  // The IDs that were sent. The app gives them, so they are no text of the students and
  // their digits are no numbers of theirs.
  ids: ReadonlySet<string>
  // Parsed numbers found in student-written text (normalized).
  numbers: ReadonlySet<string>
  // Structured sent data for this screen, keyed by table key.
  tables: Readonly<Record<string, readonly SentTableRow[]>>
  // Structured sent data from `alsoRead` screens, keyed by toolId -> tableKey.
  otherTables: Readonly<
    Record<string, Readonly<Record<string, readonly SentTableRow[]>>>
  >
}

export type CandidateSuggestion = {
  sort: AiSuggestionSort
  kind: string
  tableKey: string
  rowId: string | null
  columnKey: string | null
  cells: SuggestedCells
  held: SuggestedCells
  why: string
  quote: string
  optionTexts: string[] | null
}

export type EarlierScreenSuggestion = Pick<
  CandidateSuggestion,
  | "sort"
  | "kind"
  | "tableKey"
  | "rowId"
  | "columnKey"
  | "cells"
  | "held"
  | "optionTexts"
> & { state: "pending" | "accepted" | "rejected" | "lapsed" }

export type ScreenCheckContext = {
  material: SentMaterial
  read: JsonObject
  now: JsonObject
  otherNow: Readonly<Record<string, JsonObject | undefined>>
  // Earlier stored suggestions plus already-kept suggestions in this batch.
  before: readonly EarlierScreenSuggestion[]
}

export type ScreenRules = {
  toolId: string
  // Plain description shown in the Check with AI dialog of what leaves the server.
  whatIsSent: string
  send: readonly SendSpec[]
  alsoRead: readonly AlsoReadSpec[]
  changeable: readonly ChangeableCell[]
  additions: readonly AdditionTarget[]
  kinds: Readonly<Record<string, KindSpec>>
  // Screen-specific guidance appended to the shared system prompt.
  instructions: string
  // Optional screen-specific rule check; return undefined to drop, or a modified
  // candidate (e.g. downgrading a change to a note).
  check?: (
    candidate: CandidateSuggestion,
    ctx: ScreenCheckContext
  ) => CandidateSuggestion | undefined
  // Optional post-filter across the kept list (e.g. cap additions of one table to 5).
  postCheck?: (kept: CandidateSuggestion[]) => CandidateSuggestion[]
  // Optional pure practice answer for local dev / tests without an API key.
  practice?: (sent: SentMaterial) => ScreenAiAnswer
}
