// The lists of what AI is asked and proposes. The code is what is stored, so one is
// never renamed.

// What a request to the AI was for.
export const aiPurposes = ["minutes", "screen_check"] as const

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

// Whether a suggestion proposes new cell values or points out something only a person can fix.
export const aiSuggestionModes = ["change", "note"] as const

export type AiSuggestionMode = (typeof aiSuggestionModes)[number]

// Whether the AI or the app itself found it.
export const aiSuggestionSources = ["ai", "app"] as const

export type AiSuggestionSource = (typeof aiSuggestionSources)[number]

// What a suggestion gives a row, by the keys of the form's cells.
export type SuggestedCells = Record<string, string>
