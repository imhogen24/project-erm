import {
  gridNumber,
  type ItemGridValue,
} from "@imhogen/engine/fields/item-grid"

const NOTHING_HELD: ReadonlyMap<string, number> = new Map()

// The typed numbers of one cell of a grid by row, each row's by item in the order of
// `items`. Only what is held is read: a long list of rows under a long list of items is
// mostly empty, and asking for every cell of it holds up the server.
export function numbersByRow(
  cells: ItemGridValue["cells"],
  items: Iterable<string>,
  key: string
): (row: string) => ReadonlyMap<string, number> {
  const byRow = new Map<string, Map<string, number>>()

  for (const item of new Set(items)) {
    for (const [row, held] of Object.entries(cells[item] ?? {})) {
      const number = gridNumber(held[key])

      if (number === undefined) {
        continue
      }

      const numbers = byRow.get(row) ?? new Map<string, number>()

      numbers.set(item, number)
      byRow.set(row, numbers)
    }
  }

  return (row) => byRow.get(row) ?? NOTHING_HELD
}
