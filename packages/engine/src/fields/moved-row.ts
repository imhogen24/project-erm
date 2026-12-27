// The rows of a table with one of them put in another place, such as a section of a
// thesis chapter moved up. The row itself is the same, so its canvas goes with it. The
// same rows when there is no such place.
export function withRowMoved<Row>(
  rows: readonly Row[],
  from: number,
  to: number
): Row[] {
  const row = rows[from]

  return row === undefined || to < 0 || to >= rows.length
    ? [...rows]
    : rows.toSpliced(from, 1).toSpliced(to, 0, row)
}
