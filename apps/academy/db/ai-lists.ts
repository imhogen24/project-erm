// The lists of what AI is asked and proposes. The code is what is stored, so one is
// never renamed.

// What a request to the AI was for.
export const aiPurposes = ["minutes", "chapter_draft", "screen"] as const

export type AiPurpose = (typeof aiPurposes)[number]

export const aiSuggestionSorts = ["change", "note", "addition"] as const

export type AiSuggestionSort = (typeof aiSuggestionSorts)[number]

export const aiRequestStates = ["running", "done", "failed"] as const

export const aiSuggestionStates = [
  "pending",
  "accepted",
  "rejected",
  // Nobody decided it before the work it was for became final.
  "lapsed",
] as const

export type AiSuggestionState = (typeof aiSuggestionStates)[number]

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
