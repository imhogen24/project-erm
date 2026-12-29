import { screenCheckMessages } from "./ai-check"

// The suggestions that wait on a screen, as the box above its sheet shows them. What the
// server does with them is in server/ai-check/.

export const screenSuggestionMessages = {
  onlyStudents: screenCheckMessages.onlyStudents,
  notSaved: "Your latest changes are not saved yet.",
  nothingFound: "Nothing to point out.",
  failed: screenCheckMessages.failed,
  rowChanged: "This row was changed since.",
  rowRemoved: "This row was removed.",
  // A field outside a table.
  answerChanged: "This answer was changed since.",
  // The row a changed link would name.
  linkGone: "The row it names was removed.",
  onlyNote: "There is nothing to accept here.",
} as const

// Where a suggestion is in the sheet: a field, a table, or a cell of a row.
export type SuggestionPlace = {
  field: string
  row?: { key: string; index: number; column: string }
}

export type ShownScreenSuggestion = {
  id: string
  // "Missing unit".
  title: string
  isNote: boolean
  // "DS-007, Unit".
  where: string
  place: SuggestionPlace
  // The new values, each with the present one. None for a note.
  cells: { label: string; now: string; was: string }[]
  why: string
  // "" for what the app found itself.
  quote: string
  // Why it cannot be accepted any more.
  stop?: string
}

// "This screen, Life Phase Reqs and System Reqs are sent to Anthropic, an AI service."
export function sentLine(otherScreens: readonly string[]): string {
  const names = ["This screen", ...otherScreens]

  return `${new Intl.ListFormat("en-GB").format(names)} ${
    names.length === 1 ? "is" : "are"
  } sent to Anthropic, an AI service.`
}
