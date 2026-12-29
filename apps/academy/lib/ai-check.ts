import type { JsonObject } from "@imhogen/engine/db/schema"

import type {
  AiSuggestionMode,
  SuggestedCells,
  WarningPlace,
} from "@/db/ai-lists"
import type { Around } from "@/lib/live-values"

export type { WarningPlace }

// Shared rules, kinds and messages for AI checks of screens. Workbook-specific rules live
// in workbooks/<workbook>/ai-check.ts and are listed in workbooks/ai-checks.ts.

export const MOST_SCREEN_CHECKS_IN_A_DAY = 30

export type CheckKind = {
  name: string
  // Used when the AI's Why is empty, over 300 characters, or invents a number. For a warning
  // it is the app's own advice.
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
  nothingToPointOut: "Nothing to point out.",
  dismissFailed: "This could not be dismissed. Try again.",
  notSaved: "Your latest changes are not saved yet.",
  acceptFailed: "This could not be accepted. Try again.",
  rowChanged: "This row was changed since.",
  rowRemoved: "This row was removed.",
  // A field outside a table.
  answerChanged: "This answer was changed since.",
  // The row a changed link would name.
  linkGone: "The row it names was removed.",
  onlyNote: "There is nothing to accept here.",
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

// One row as sent to the AI or read by appFindings / checkSuggestion.
export type SentRow = {
  key: string
  cells: Readonly<Record<string, string>>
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

export type CandidateSuggestion = {
  kind: string
  mode: AiSuggestionMode
  tableKey: string
  rowId: string | null
  secondRowId: string | null
  cells: SuggestedCells
  // What the cells held when they were read, and the second row's under `secondRowKey`.
  held: SuggestedCells
  reason: string
  quote: string
}

export type FurtherCheckResult = "keep" | "note" | "drop"

// What the results of a screen are worked out from.
export type ScreenAnswers = {
  values: JsonObject
  around: Around
}

// A result that fails, as the app finds it. Kind, place and key together say which warning
// it is, so several of one kind may stand on one table.
export type ScreenWarning = {
  kind: string
  place: WarningPlace
  // Stays the same while numbers change: the row ID, or what a table warning is about.
  key: string
  // Written by the same functions that write the numbers on the screen.
  sentence: string
  // The app's own advice, in place of the fallback of its kind.
  advice?: string
  // Not sent to the AI for advice, and any it gives is dropped.
  noAiAdvice?: boolean
  // What the cells it is about hold, for a warning on a table. Left out, the typed cells of
  // its row, or its cell of a grid.
  watchedCells?: SuggestedCells
}

// One with nothing in it is not sent.
export type SentEntry = { label: string; value: string | undefined }

// What the app worked out, sent beside the answers. A quote never comes from it and it can
// never be changed, but its numbers are known.
export type AlsoSent = {
  results?: readonly {
    title: string
    rows: readonly { heading: string; entries: readonly SentEntry[] }[]
  }[]
  // Limits of the project.
  limits?: readonly SentEntry[]
}

export type WarningRules = {
  // What the dialog says is sent, and to whom.
  sentText: string
  // Pure function for the warnings of the screen now. The browser runs it as people type.
  find: (answers: ScreenAnswers) => ScreenWarning[]
}

export type ScreenAiCheck = {
  toolId: string
  otherScreens?: readonly ContextScreenRule[]
  fields?: FieldCheckRule
  tables?: Readonly<Record<string, TableCheckRule>>
  // Kinds the AI looks for on this screen.
  kinds: readonly string[]
  // Instructions specific to this screen.
  instructions: string
  // Pure function for what the app finds itself.
  appFindings?: (sent: SentAnswers) => AppFinding[]
  // Pure function that checks one suggestion further after standard checks.
  checkSuggestion?: (
    suggestion: CandidateSuggestion,
    context: {
      sent: SentAnswers
      findings: readonly AppFinding[]
      // The kind's own sentence took the place of the AI's Why.
      isWhyRefused: boolean
    }
  ) => FurtherCheckResult
  // Pure function for the results and limits sent as well.
  alsoSent?: (answers: ScreenAnswers) => AlsoSent
  // Whole words this screen refuses in a Why and in advice.
  refusedWords?: readonly string[]
  // The results that fail, repeated beside the sheet with one piece of advice each.
  warnings?: WarningRules
}

export type WorkbookAiCheck = {
  kinds?: Readonly<Record<string, CheckKind>>
  screens: Readonly<Record<string, ScreenAiCheck>>
}

export const screenCheckPath = (projectId: string, toolId: string) =>
  `/api/projects/${projectId}/tools/${toolId}/suggestions`

export type AskedForScreenCheck =
  { status: "done"; count: number } | { status: "refused"; message: string }

// Of a dismissal, a rejection and an accept.
export type DismissScreenAiResult =
  { status: "saved" } | { status: "refused"; message: string }

// What the dialog says is sent, for a screen whose rule has no words of its own: "This
// screen, Life Phase Reqs and System Reqs are sent to Anthropic, an AI service."
export function sentLine(otherScreens: readonly string[]): string {
  const names = ["This screen", ...otherScreens]

  return `${new Intl.ListFormat("en-GB").format(names)} ${
    names.length === 1 ? "is" : "are"
  } sent to Anthropic, an AI service.`
}

// New values the AI proposes, which a student accepts or rejects.
export type StoredScreenChange = {
  id: string
  entryKind: "change"
  title: string
  place: WarningPlace
  // Each new value with the present one.
  cells: { label: string; now: string; was: string }[]
  why: string
  quote: string
  // Why it cannot be accepted any more.
  stop?: string
}

// What waits on a screen, as the page hands it to the browser.
export type StoredScreenAiEntry =
  | {
      id: string
      entryKind: "warning"
      kind: string
      warningKey: string
      place: WarningPlace
      sentence: string
      advice: string | null
      held: SuggestedCells
    }
  | {
      id: string
      entryKind: "note"
      title: string
      place: WarningPlace
      why: string
      // "" for a note the app found.
      quote: string
    }
  | StoredScreenChange

// What the box AI suggestions shows.
export type ShownScreenWarning = {
  id: string
  entryKind: "warning"
  title: string
  key: string
  place: WarningPlace
  whereLabel: string
  sentence: string
  advice: string
  isAiAdvice: boolean
}

export type ShownScreenNote = {
  id: string
  entryKind: "note"
  title: string
  place: WarningPlace
  whereLabel: string
  why: string
  quote: string
}

export type ShownScreenChange = StoredScreenChange & { whereLabel: string }

export type ShownScreenAiEntry =
  ShownScreenWarning | ShownScreenNote | ShownScreenChange
