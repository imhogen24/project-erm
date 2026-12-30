import type { JsonObject } from "@imhogen/engine/db/schema"
import type { ListColumn } from "@imhogen/engine/fields/list-cell"
import { z } from "zod"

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
  stale: "Someone else saved this screen. Reload to see their changes.",
  nothingToPointOut: "Nothing to point out.",
  dismissFailed: "This could not be dismissed. Try again.",
  acceptFailed: "This could not be accepted. Try again.",
  notSaved: "Your latest changes are not saved yet.",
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

// Which cells of an item grid are sent. Nothing in a grid can be changed or added to: the AI
// only leaves notes there.
export type GridCheckRule = {
  // Of the table its rows come from, by the keys of `shows`. Its ID is always sent.
  shows?: readonly string[]
  // A row's own cells.
  own?: readonly string[]
  // The cells of each item.
  cells?: readonly string[]
}

export type ContextScreenRule = {
  toolId: string
  fields?: readonly string[]
  tables?: Readonly<Record<string, readonly string[]>>
  grids?: Readonly<Record<string, GridCheckRule>>
  // Sends only the rows of a table whose column holds this.
  onlyWhere?: Readonly<Record<string, { column: string; is: string }>>
}

// Further cells a note rests on, beside the one it is at. It goes once one of them changes.
// A change of the kind can then no longer be accepted, for those of its own row.
export type RestsOn = {
  // Of its own row.
  row?: readonly string[]
  // Of its second row. Left out, the same cell where that is in the same table or grid.
  second?: readonly string[]
  // Of the row its item is, where the items are rows of a table of the same screen.
  item?: readonly string[]
  // Values of other screens, such as a load's design load, by a key of their own. A pure
  // function. The next check judges them, and lets a waiting note go once one changed.
  elsewhere?: (
    note: Pick<CandidateSuggestion, "rowId" | "reason">,
    sent: SentAnswers
  ) => SuggestedCells
  // Of the row on another screen that a cell of its own row picks. Only for a note at a
  // cell of a table, without a second row.
  linked?: readonly LinkedCell[]
}

export type LinkedCell = {
  // Of the note's own row, with the ID of the other one.
  cell: string
  toolId: string
  table: string
  column: string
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

// A row of an item grid as it was sent. A pick is its text, without its letter.
export type SentGridRow = {
  // The ID the grid keeps. The AI knows the row by `name`, such as "criterion 3".
  key: string
  name: string
  shows: Readonly<Record<string, string>>
  own: Readonly<Record<string, string>>
  // By the item's ID and the cell's key.
  cells: Readonly<Record<string, Readonly<Record<string, string>>>>
}

export type SentGrid = {
  // The IDs of its items.
  items: readonly string[]
  // The table of the same screen whose rows they are, if they are.
  itemsTable?: string
  rows: readonly SentGridRow[]
}

export type SentScreenData = {
  toolId: string
  fields: Readonly<Record<string, string>>
  tables: Readonly<Record<string, readonly SentRow[]>>
  grids?: Readonly<Record<string, SentGrid>>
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

// The same for a cell of the row its item is.
export const itemRowKey = (cell: string) => `item:${cell}`

// The key in `held` for a value on another screen that a note rests on (such as a load's
// design load). Checked on the server at the next check, and ignored in the browser.
export const otherHeldKey = (key: string) => `other:${key}`

const LINKED = "linked:"

// The same for a cell of a row on another screen. The key says where that is, so a note can
// be compared with the records alone. No key and no ID of a screen has a slash.
export const linkedCellKey = ({ cell, toolId, table, column }: LinkedCell) =>
  `${LINKED}${[cell, toolId, table, column].join("/")}`

export function linkedCellOf(key: string): LinkedCell | undefined {
  if (!key.startsWith(LINKED)) {
    return undefined
  }

  const [cell = "", toolId = "", table = "", column = ""] = key
    .slice(LINKED.length)
    .split("/")

  return { cell, toolId, table, column }
}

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
  // The rest of the place of a note, where the cells in `held` do not say it: in a grid,
  // with a second row elsewhere, or resting on further cells. An `itemId` of "" is a cell
  // of the grid row's own.
  itemId?: string
  cellKey?: string
  secondTableKey?: string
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
  // Only asked of a screen with grids.
  item?: string | null
  secondTable?: string | null
  cells: { cell: string; value: string | null }[]
  why: string
  quote: string
}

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
  // Pure function for the warnings of the screen now. The browser runs it as people type.
  find: (answers: ScreenAnswers) => ScreenWarning[]
}

export type ScreenAiCheck = {
  toolId: string
  // What the dialog says is sent, and to whom. Only a screen with one has the button Check
  // with AI and the box AI suggestions.
  sentText?: string
  otherScreens?: readonly ContextScreenRule[]
  fields?: FieldCheckRule
  tables?: Readonly<Record<string, TableCheckRule>>
  // Its item grids, in which the AI may only leave notes.
  grids?: Readonly<Record<string, GridCheckRule>>
  // By the kind of a note or a change.
  restsOn?: Readonly<Record<string, RestsOn>>
  // Where the AI may add something. Left out, nowhere.
  additions?: readonly AdditionRule[]
  // Kinds the AI looks for on this screen.
  kinds: readonly string[]
  // Instructions specific to this screen.
  instructions: string
  // Pure function for what the app finds itself.
  appFindings?: (sent: SentAnswers) => AppFinding[]
  // Whether a Why must give way to the kind's own sentence for more than the shared reasons.
  refusesWhy?: (
    why: string,
    at: Pick<CandidateSuggestion, "tableKey" | "rowId" | "itemId">,
    sent: SentAnswers
  ) => boolean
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
  // What a note is about, where only its Why says it, such as the one specification it
  // names. Two notes with another one are not the same. Read from a stored Why too.
  noteIdentity?: (
    note: Pick<CandidateSuggestion, "kind" | "reason">,
    sent: SentAnswers
  ) => string | undefined
  // What the practice helper answers where no key is set. Left out, it looks for a few
  // vague words (server/ai/practice.ts).
  practice?: (sent: SentAnswers) => AnsweredSuggestion[]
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

// An accepted suggestion comes with the screen as it is saved then.
export type AcceptScreenAiResult =
  | { status: "saved"; updatedAt: string; values: JsonObject }
  | { status: "refused"; message: string }

export type DismissScreenAiResult =
  { status: "saved" } | { status: "refused"; message: string }

// The items of a list a note is about, known by their texts, as their letters move.
export type NotedItems = {
  texts: string[]
  // The text part of an item.
  part: string
  itemName: string
  labels: ListColumn["labels"]
}

export type AdditionPlace =
  | {
      to: "list"
      part: string
      itemName: string
      labels: ListColumn["labels"]
    }
  | {
      to: "table"
      firstColumn: string
      parents?: { table: string; nameColumn: string }
    }

// New values that a student accepts or rejects. Without a table they are for a field of the
// screen itself.
export type ScreenProposal = {
  mode: AiSuggestionMode
  tableKey: string
  rowId: string | null
  // Of a change about two rows. Its values are for the first.
  secondRowId?: string
  columnKey: string | null
  cells: SuggestedCells
  held: SuggestedCells
  addition?: AdditionPlace
  // The columns the box shows, in the order of the table.
  columns: { key: string; label: string }[]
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
      // What the cells held that a note of the AI is about.
      held?: SuggestedCells
      items?: NotedItems
    }
  | {
      id: string
      entryKind: "proposal"
      title: string
      place: WarningPlace
      why: string
      quote: string
      proposal: ScreenProposal
    }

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
  // The items it is about, each with its letter of now.
  about?: { label: string; texts: string[] }
  item?: ItemAt
}

// Where an item of a list is, in the cell of the place.
export type ItemAt = { index: number; part: string }

export type ShownScreenProposal = {
  id: string
  entryKind: "proposal"
  title: string
  place: WarningPlace
  whereLabel: string
  why: string
  quote: string
  // What it gives, with what is there now for a change. "" for an empty cell.
  gives: { label: string; text: string; was?: string }[]
  // Why it can only be rejected.
  stop?: string
  // Where a new item would go.
  item?: ItemAt
}

export type ShownScreenAiEntry =
  ShownScreenWarning | ShownScreenNote | ShownScreenProposal
