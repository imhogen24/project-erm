// A few things side by side, as the page Plans and a workspace compare the plans.
// The table itself runs in the browser (components/website/comparison-table.tsx), so
// what it needs is here, apart from the data it is given.

// Drawn as a tick and as a quiet short line. The words are for a screen reader alone.
export const YES = "Yes"

export const NO = "Not included"

// One thing compared, such as a plan.
export type ComparedColumn<Key extends string = string> = {
  key: Key
  name: string
  // One short word for it, on the switch of a phone.
  shortName: string
}

export type ComparedRow = {
  name: string
  // What it belongs to, for a table in groups.
  group: string
  // One for each column, in order.
  cells: string[]
}

export type Comparison<Key extends string = string> = {
  columns: ComparedColumn<Key>[]
  rows: ComparedRow[]
}

// The rows by their group, each group where its first row stands.
export const rowGroups = (rows: ComparedRow[]) =>
  [...new Set(rows.map(({ group }) => group))].map((name) => ({
    name,
    rows: rows.filter(({ group }) => group === name),
  }))

// Where the column to show alone stands: the one somebody chose, or else the one to start
// on, or else the first. A column can go while the page is open.
export function columnToShow(
  columns: readonly { key: string }[],
  ...wanted: (string | undefined)[]
): number {
  for (const key of wanted) {
    const index = columns.findIndex((column) => column.key === key)

    if (index !== -1) {
      return index
    }
  }

  return 0
}
