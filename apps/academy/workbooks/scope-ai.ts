import type { CandidateSuggestion, CheckKind } from "@/lib/ai-check"

// What the AI rules of the first phases of process design (03A) and research (04A) share:
// the kind both look for, and on which cells each kind may stand.

export const DESIGN_IN_SCOPE = "design_in_scope"

export const scopeKinds = {
  [DESIGN_IN_SCOPE]: {
    name: "Machine or plant design in the scope",
    fallback:
      "This belongs in a linked design project. Leave it out of this scope.",
  },
} as const satisfies Record<string, CheckKind>

// The columns of each table by its key, and the fields of the screen itself under "".
export type CellsByTable = Readonly<Record<string, readonly string[]>>

export type PlacesByKind = Readonly<Record<string, CellsByTable>>

export const WORDING_KINDS = [
  "vague_word",
  "missing_number",
  "missing_unit",
] as const

// The three kinds about wording, on every text of a screen.
export const wordingOn = (texts: CellsByTable): PlacesByKind =>
  Object.fromEntries(WORDING_KINDS.map((kind) => [kind, texts]))

// The cells of its own row a suggestion names. What it held of a second row has a colon in
// its key, and with further cells in `held` the one it is at is `cellKey`.
export const cellsNamedBy = ({
  held,
  cellKey,
}: Pick<CandidateSuggestion, "held" | "cellKey">): string[] =>
  cellKey === undefined
    ? Object.keys(held).filter((key) => !key.includes(":"))
    : [cellKey]

export function isInPlace(
  places: PlacesByKind,
  suggestion: Pick<
    CandidateSuggestion,
    "kind" | "tableKey" | "held" | "cellKey"
  >
): boolean {
  const cells = places[suggestion.kind]?.[suggestion.tableKey] ?? []

  return cellsNamedBy(suggestion).every((cell) => cells.includes(cell))
}
