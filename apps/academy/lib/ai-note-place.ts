import { secondRowKey, type CandidateSuggestion } from "./ai-check"

// Whether a note is in a row of this table and on one of the cells `on`. It may name the
// cells `with` beside it, so that it goes as well once one of those changes, and no other
// cell. A note about two rows names the second one, and any other names none.
export function isNoteOn(
  { tableKey, rowId, secondRowId, held }: CandidateSuggestion,
  {
    table,
    on,
    with: beside = [],
    isAboutTwo = false,
  }: {
    table: string
    on: readonly string[]
    with?: readonly string[]
    isAboutTwo?: boolean
  }
): boolean {
  const second = secondRowKey("")
  const cells = Object.keys(held).filter((key) => !key.startsWith(second))

  return (
    tableKey === table &&
    rowId !== null &&
    (secondRowId !== null) === isAboutTwo &&
    cells.some((cell) => on.includes(cell)) &&
    cells.every((cell) => on.includes(cell) || beside.includes(cell))
  )
}
