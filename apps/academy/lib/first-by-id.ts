// The rows by their ID, for whoever looks one up for each row of another table. Of two
// with one ID the first counts, as with `find`. A row without an ID is not among them.
export function firstById<Row extends { id: string }>(
  rows: Iterable<Row>
): ReadonlyMap<string, Row> {
  const byId = new Map<string, Row>()

  for (const row of rows) {
    if (row.id !== "" && !byId.has(row.id)) {
      byId.set(row.id, row)
    }
  }

  return byId
}
