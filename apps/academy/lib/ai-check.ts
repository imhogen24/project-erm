import { z } from "zod"

import type { AiSuggestionMode, SuggestedCells } from "@/db/ai-lists"

// Shared rules, kinds and messages for AI checks of screens. Workbook-specific rules live
// in workbooks/<workbook>/ai-check.ts and are listed in workbooks/ai-checks.ts.

export const MOST_SCREEN_CHECKS_IN_A_DAY = 30

export type CheckKind = {
  name: string
  // Used when the AI's Why is empty, over 300 characters, or invents a number.
  fallback: string
  // When true, any change of this kind becomes a note without proposed values.
  noteOnly?: boolean
}

export const sharedKinds = {
  vague_word: {
    name: "Vague word",
    fallback:
      "This word cannot be measured. Give a value or a range, with its unit.",
  },
  missing_number: {
    name: "Missing number",
    fallback: "Give a value or a range that can be measured.",
  },
  missing_unit: {
    name: "Missing unit",
    fallback: "Give the unit this is measured in.",
  },
  missing_tolerance: {
    name: "Missing tolerance",
    fallback: "Give a range, or say at least or at most.",
    noteOnly: true,
  },
  solution_not_problem: {
    name: "Solution, not problem",
    fallback: "Write what is needed, not what would solve it.",
  },
  does_not_fit_source: {
    name: "Does not fit its source",
    fallback: "The linked row is about something else.",
  },
} as const satisfies Record<string, CheckKind>

export type SharedKind = keyof typeof sharedKinds

export const screenCheckMessages = {
  nothingFilled: "Fill in this screen first.",
  running: "This screen is being checked already. Try again in a moment.",
  tooMany: `This project has asked for ${MOST_SCREEN_CHECKS_IN_A_DAY} checks in 24 hours. Try again later.`,
  off: "The AI check is not available right now.",
  failed: "The screen could not be checked. Try again.",
  phaseNotOpen: "This phase is not open.",
  onlyStudents: "Only a student on the project can do this.",
  stale: "Someone else saved this screen. Reload to see their changes.",
} as const

export type RowLinkSource = {
  // Which screen holds the target table. Omitted means the current screen.
  toolId?: string
  table: string
  // Whether the cell holds several comma-separated row IDs (multi-pick).
  multiple?: boolean
}

export type FieldCheckRule = {
  // Top-level field keys sent to the AI.
  sent: readonly string[]
  // Top-level field keys a change may fill (subset of sent).
  editable: readonly string[]
  // Top-level field keys that link to rows.
  rowLinks?: Readonly<Record<string, readonly RowLinkSource[]>>
  // Top-level field keys that hold a unit.
  unitFields?: readonly string[]
}

export type TableCheckRule = {
  // Column keys sent to the AI (the row's key column is also sent if listed).
  sent: readonly string[]
  // Column keys a change may fill.
  editable: readonly string[]
  // Column keys that link to rows.
  rowLinks?: Readonly<Record<string, readonly RowLinkSource[]>>
  // Column keys that hold a unit.
  unitColumns?: readonly string[]
}

export type ContextScreenRule = {
  toolId: string
  fields?: readonly string[]
  tables?: Readonly<Record<string, readonly string[]>>
}

// A list or a table the AI may add to. A kind that adds does nothing else.
export type ListAddition = {
  to: "list"
  kind: string
  table: string
  // The column that holds the list. In `cells` the new item is under its key.
  column: string
  // Columns of the row whose change makes the addition outdated.
  tracked: readonly string[]
  // No more once the row has so many filled items, those that wait counted too.
  fullAt?: number
}

export type TableAddition = {
  to: "table"
  kind: string
  table: string
  // The only columns the AI may fill. Any other stays empty.
  columns: readonly string[]
  // The one it must fill, and by which a row that is there already is known.
  firstColumn: string
  // The column that picks rows of another table on this screen: one at least, and each
  // there. When the name of one changes, the addition is outdated.
  parents?: { column: string; table: string; nameColumn: string }
  // How many in one answer.
  most?: number
}

export type AdditionRule = ListAddition | TableAddition

// One row as sent to the AI or read by appFindings / checkSuggestion.
export type SentRow = {
  key: string
  cells: Readonly<Record<string, string>>
  // The filled items of each list column, as texts without their letters.
  items?: Readonly<Record<string, readonly string[]>>
}

export type SentScreenData = {
  toolId: string
  fields: Readonly<Record<string, string>>
  tables: Readonly<Record<string, readonly SentRow[]>>
}

export type SentAnswers = {
  screen: SentScreenData
  otherScreens: Readonly<Record<string, SentScreenData>>
}

// A finding produced by the app itself without calling the AI.
export type AppFinding = {
  kind: string
  // Table key where the note is placed, or "" for the screen itself.
  tableKey: string
  // Distinguishes multiple findings of the same kind on the same table.
  findingKey: string
  // The items this finding names (used to check whether dismissed findings name anything new).
  named: readonly string[]
  reason: string
}

// The key in `held` for what the second row had in a cell. No column's key has a colon.
export const secondRowKey = (cell: string) => `second:${cell}`

const textList = z.array(z.string()).catch([])

// Several texts in one value of `held`: the items of a list a note is about, or what a
// finding of the app names.
export const heldTexts = (texts: readonly string[]) => JSON.stringify(texts)

export function textsHeld(held: string | undefined): string[] {
  try {
    return textList.parse(JSON.parse(held ?? "[]"))
  } catch {
    return []
  }
}

export type CandidateSuggestion = {
  kind: string
  mode: AiSuggestionMode
  tableKey: string
  rowId: string | null
  secondRowId: string | null
  cells: SuggestedCells
  // What the cells held when they were read, and the second row's under `secondRowKey`. For
  // a note on items of a list, their texts (`textsHeld`). For an addition, what it rests on:
  // the tracked columns of its row, or the name of each parent by its ID.
  held: SuggestedCells
  reason: string
  quote: string
}

export type FurtherCheckResult = "keep" | "note" | "drop"

// What the AI answers for one suggestion (server/ai-check/schema.ts).
export type AnsweredSuggestion = {
  kind: string
  mode: AiSuggestionMode
  table: string | null
  row: string | null
  secondRow: string | null
  cells: { cell: string; value: string | null }[]
  why: string
  quote: string
}

export type ScreenAiCheck = {
  toolId: string
  // The sentence that tells students what leaves the app. A screen with one has the button
  // Check with AI and the box with suggestions.
  whatIsSent?: string
  otherScreens?: readonly ContextScreenRule[]
  fields?: FieldCheckRule
  tables?: Readonly<Record<string, TableCheckRule>>
  // Where the AI may add something. Left out, nowhere.
  additions?: readonly AdditionRule[]
  // Kinds the AI looks for on this screen.
  kinds: readonly string[]
  // Instructions specific to this screen.
  instructions: string
  // Pure function for what the app finds itself.
  appFindings?: (sent: SentAnswers) => AppFinding[]
  // Pure function that checks one suggestion further after standard checks.
  checkSuggestion?: (
    suggestion: CandidateSuggestion,
    context: { sent: SentAnswers; findings: readonly AppFinding[] }
  ) => FurtherCheckResult
  // What the practice helper answers where no key is set. Left out, it looks for a few
  // vague words (server/ai/practice.ts).
  practice?: (sent: SentAnswers) => AnsweredSuggestion[]
}

export type WorkbookAiCheck = {
  kinds?: Readonly<Record<string, CheckKind>>
  screens: Readonly<Record<string, ScreenAiCheck>>
}

export const screenCheckPath = (projectId: string, toolId: string) =>
  `/api/projects/${projectId}/tools/${toolId}/suggestions`

export type AskedForScreenCheck =
  { status: "done"; count: number } | { status: "refused"; message: string }
