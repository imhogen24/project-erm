// What a PDF preview field shows one person: View, or why there is nothing to
// view. `name` is what the field points to, such as "D1.15 Project Brief &
// Draft Budget". The server works it out; the screen only shows it.
export type PreviewState =
  | { status: "ready"; name: string; href: string }
  | { status: "notStarted"; name: string }
  | { status: "noAccess"; name: string }
  // The row's document is not needed on this project, such as negotiation
  // notes for a contract the client accepted as it was.
  | { status: "notNeeded"; name: string }

// Each PDF preview of a tool: a field by its key, and a table cell by
// `previewCellKey`.
export type PreviewStates = Record<string, PreviewState>

export const previewNotes = {
  notStarted: "Not started",
  noAccess: "No access",
  notNeeded: "Not needed",
} as const

// The key of a table cell's PDF preview among a tool's previews, such as
// "coreVariables.0.source". A field key holds no dot, so the two never meet.
export function previewCellKey(table: string, row: number, column: string) {
  return `${table}.${row}.${column}`
}

// The tools a fixed row's cell shows in place of its column's input
// (`rowPreviews`): none, one such as "D1.1", or several joined by " + ",
// such as D10.3's "D1.15 + P1.6", the brief and the Pr-Set.
export function rowPreviewsOf(named: string | undefined): string[] {
  return (named ?? "").split(" + ").filter((tool) => tool.trim() !== "")
}

// The key of the preview at `place` among a cell's previews: the cell's own
// key for the first, then "#2", "#3" after it.
export function previewKeyAt(cellKey: string, place: number) {
  return place === 0 ? cellKey : `${cellKey}#${place + 1}`
}
