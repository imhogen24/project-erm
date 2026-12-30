import type { CandidateSuggestion, RestsOn } from "./ai-check"

// Where each kind of suggestion may be: its table, and the cells it is about.
export type KindPlaces = Readonly<
  Record<string, { table: string; cells: readonly string[] }>
>

// Whether a suggestion is at the place of its kind. A note also holds the cells it rests
// on (`restsOn`), and those of its second row under a key with a colon.
export function isAtKindPlace(
  { kind, mode, tableKey, cells, held }: CandidateSuggestion,
  places: KindPlaces,
  restsOn: Readonly<Record<string, RestsOn>> = {}
): boolean {
  const place = places[kind]

  if (!place || place.table !== tableKey) {
    return false
  }

  if (mode === "change") {
    return Object.keys(cells).every((cell) => place.cells.includes(cell))
  }

  const about = Object.keys(held).filter((key) => !key.includes(":"))
  const further = restsOn[kind]?.row ?? []

  return (
    about.some((cell) => place.cells.includes(cell)) &&
    about.every((cell) => place.cells.includes(cell) || further.includes(cell))
  )
}
