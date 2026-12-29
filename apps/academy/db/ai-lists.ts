// The lists of what AI is asked and proposes. The code is what is stored, so one is
// never renamed.

// What a request to the AI was for.
export const aiPurposes = ["minutes", "chapter_draft", "screen"] as const

export type AiPurpose = (typeof aiPurposes)[number]

export const aiRequestStates = ["running", "done", "failed"] as const

export const aiSuggestionStates = [
  "pending",
  "accepted",
  "rejected",
  "dismissed",
  // Nobody decided it before the work it was for became final or submitted.
  "lapsed",
] as const

export type AiSuggestionState = (typeof aiSuggestionStates)[number]

export const aiEntryKinds = ["suggestion", "note", "warning"] as const

export type AiEntryKind = (typeof aiEntryKinds)[number]

// A second row in another table that a warning or note also points to.
export type SecondRow = {
  field: string
  rowId: string
  label?: string
}

// Where on a screen a warning or note sits: a row cell, a cell of a grid, or a whole table.
export type WarningPlace =
  | {
      type: "rowCell"
      field: string
      rowId: string
      column: string
      secondRow?: SecondRow
    }
  | {
      type: "gridCell"
      field: string
      // "" for a cell of the row's own, before or after the items.
      itemId: string
      rowId: string
      column: string
      secondRow?: SecondRow
    }
  | {
      type: "table"
      field: string
      secondRow?: SecondRow
    }

// What a suggestion gives a row, by the keys of the form's cells.
export type SuggestedCells = Record<string, string>

// A row of approved work that a drafted text names, as it was when the AI read it.
export type SuggestionSource = {
  // As the text names it, such as "P6.3 TST-01".
  name: string
  // The screen it is on, and the code of its part there. None for what is known of a
  // whole phase, such as that it was skipped.
  toolId?: string
  part?: string
  cells: { label: string; value: string }[]
}
