import type { CandidateSuggestion } from "@/lib/ai-check"
import { isOnCell } from "@/lib/ai-rule-parts"

// Whether a note of the AI is at this cell of a table. For a kind with further cells in
// `restsOn`, whose place is kept in `cellKey`: naming only one of those is not enough.
export const isNoteAt = (
  suggestion: CandidateSuggestion,
  table: string,
  column: string
): boolean =>
  suggestion.cellKey === column && isOnCell(suggestion, table, column)
