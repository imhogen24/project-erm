// The lists of what AI is asked and proposes. The code is what is stored, so one is
// never renamed.

// What a request to the AI was for.
export const aiPurposes = ["minutes", "chapter_draft", "screen_check"] as const

export type AiPurpose = (typeof aiPurposes)[number]

export const aiRequestStates = ["running", "done", "failed"] as const

export const aiSuggestionStates = [
  "pending",
  "accepted",
  "rejected",
  // Nobody decided it before the work it was for became final.
  "lapsed",
] as const

export type AiSuggestionState = (typeof aiSuggestionStates)[number]

// Whether a suggestion proposes new cell values, points out something only a person can fix, or
// adds a row to a table or an item to a list.
export const aiSuggestionModes = ["change", "note", "addition"] as const

export type AiSuggestionMode = (typeof aiSuggestionModes)[number]

// Whether the AI or the app itself found it.
export const aiSuggestionSources = ["ai", "app"] as const

export type AiSuggestionSource = (typeof aiSuggestionSources)[number]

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
