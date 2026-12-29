import type { JsonObject } from "@imhogen/engine/db/schema"

import type { SuggestedCells, WarningPlace } from "@/db/ai-lists"
import type { Around } from "@/lib/live-values"

export type { WarningPlace }

// Shared types for the screen AI helper. Nothing here knows any workbook: each
// workbook adds its own rules file and registers it in workbooks/ai-rules.ts.

export type WarningKind = {
  id: string
  // Shown as the heading of the warning, such as "Mesh too coarse".
  name: string
  // The app's own advice, used when the AI gives none, its advice fails a check,
  // or a cell of the row changed since the check.
  advice: string
}

export type NoteKind = {
  id: string
  name: string
  // The app's own sentence when the AI's Why fails a check.
  defaultWhy: string
}

export type ScreenWarning = {
  kind: string
  place: WarningPlace
  // Stays the same while numbers change: the row ID, or what a table warning is about.
  key: string
  // Written by the same functions that write the numbers on the screen.
  sentence: string
  // Optional app's own advice in place of that of its kind.
  advice?: string
  // When true, this warning is not sent to the AI for advice and any AI advice for it is dropped.
  noAiAdvice?: boolean
  // Snapshot of the cells whose change falls back to the app's own advice. Left out on
  // a rowCell warning, the typed cells of that row are watched automatically.
  watchedCells?: SuggestedCells
}

// One with nothing in it is not sent.
export type MaterialEntry = { label: string; value: string | undefined }

export type MaterialRow = {
  heading: string
  // Text and numbers students typed. Quotes may come from these.
  studentCells?: readonly MaterialEntry[]
  // Values the app worked out for this row. Quotes may never come from these,
  // and they can never be changed, but their numbers are known numbers.
  results?: readonly MaterialEntry[]
}

export type MaterialSection = {
  title: string
  rows: readonly MaterialRow[]
}

export type ScreenMaterial = {
  sections: readonly MaterialSection[]
  // Worked-out results outside rows. Quotes may never come from these.
  results?: readonly MaterialEntry[]
  // Project limits. Quotes may never come from these.
  limits?: readonly MaterialEntry[]
}

export type ScreenWarningsInput = {
  values: JsonObject
  around: Around
}

export type CheckedNoteCandidate = {
  kind: string
  place: WarningPlace
  why: string
  quote: string
  // True when the AI's Why was refused for any reason and replaced with the kind's own sentence.
  whyRefused: boolean
}

export type ScreenAiRules = {
  toolId: string
  // Shown in the Check with AI dialog to say what is sent and to whom.
  sentText: string
  // Screen-specific guidance appended to the shared AI instructions.
  instructions?: string
  // Extra screens to read beside those in lib/live-values.ts, if any.
  reads?: readonly string[]
  warningKinds: readonly WarningKind[]
  // Whether the AI also looks for notes of its own on this screen.
  askNotes?: boolean
  noteKinds?: readonly NoteKind[]
  // Extra whole words refused in advice and in a note's Why on this screen.
  refusedWords?: readonly string[]
  // Pure function returning the warnings the app finds on this screen now.
  warnings: (input: ScreenWarningsInput) => ScreenWarning[]
  // Pure function returning what is sent to the AI.
  material: (input: ScreenWarningsInput) => ScreenMaterial
  // Optional further check on an AI note. Return false to drop the note.
  checkNote?: (
    note: CheckedNoteCandidate,
    input: ScreenWarningsInput
  ) => boolean
}

// Stored pending entries handed from the server to the browser.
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
      kind: string
      title: string
      place: WarningPlace
      why: string
      quote: string
      held: SuggestedCells
    }

// What the box AI suggestions renders for a warning.
export type ShownScreenWarning = {
  id: string
  entryKind: "warning"
  kind: string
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
  kind: string
  title: string
  place: WarningPlace
  whereLabel: string
  why: string
  quote: string
}

export type ShownScreenAiEntry = ShownScreenWarning | ShownScreenNote

export const screenAiMessages = {
  nothingToPointOut: "Nothing to point out.",
  notSaved: "Your latest changes are not saved yet.",
  notOpen: "This phase is not open.",
  onlyStudents: "Only a student on the project can do this.",
  noRules: "This screen has no AI check.",
  failed: "The check could not be run. Try again.",
}

export const screenAiPath = (projectId: string, toolId: string) =>
  `/api/projects/${encodeURIComponent(projectId)}/tools/${encodeURIComponent(toolId)}/ai-check`

export type AskedForScreenAi =
  { status: "done"; count: number } | { status: "refused"; message: string }

export type DismissScreenAiResult =
  { status: "saved" } | { status: "refused"; message: string }
