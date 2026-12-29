// Which rows of two lists are the same, for a table whose rows have no ID. Equal rows are
// matched first, in their order. What is left between them is matched by place, and the
// rest is only in one of the two.
export type RowPair =
  | { before: number; after: number }
  | { before: number; after?: undefined }
  | { before?: undefined; after: number }

// Above this many comparisons the first equal row that follows is taken, so a very long
// file never holds the server.
const MOST_COMPARED = 4_000_000

type Match = { before: number; after: number }

function firstThatFollow(
  before: readonly string[],
  after: readonly string[]
): Match[] {
  const places = new Map<string, { at: number[]; next: number }>()

  after.forEach((row, place) => {
    const held = places.get(row)

    if (held) {
      held.at.push(place)
    } else {
      places.set(row, { at: [place], next: 0 })
    }
  })

  let from = 0

  return before.flatMap((row, place) => {
    const held = places.get(row)

    while (held && held.next < held.at.length && held.at[held.next]! < from) {
      held.next += 1
    }

    const next = held?.at[held.next]

    if (next === undefined) {
      return []
    }

    from = next + 1

    return [{ before: place, after: next }]
  })
}

// The longest run of equal rows that are in the same order in both.
function longestCommon(
  before: readonly string[],
  after: readonly string[]
): Match[] {
  const width = after.length + 1
  const lengths = new Uint32Array((before.length + 1) * width)

  for (let row = before.length - 1; row >= 0; row -= 1) {
    for (let place = after.length - 1; place >= 0; place -= 1) {
      lengths[row * width + place] =
        before[row] === after[place]
          ? lengths[(row + 1) * width + place + 1]! + 1
          : Math.max(
              lengths[(row + 1) * width + place]!,
              lengths[row * width + place + 1]!
            )
    }
  }

  const matches: Match[] = []
  let row = 0
  let place = 0

  while (row < before.length && place < after.length) {
    if (before[row] === after[place]) {
      matches.push({ before: row, after: place })
      row += 1
      place += 1
    } else if (
      lengths[(row + 1) * width + place]! >= lengths[row * width + place + 1]!
    ) {
      row += 1
    } else {
      place += 1
    }
  }

  return matches
}

// The pairs in the order of the rows, a removed row where it was. Each row is given as a
// text that is the same for equal rows.
export function matchedRows(
  before: readonly string[],
  after: readonly string[]
): RowPair[] {
  const equal =
    before.length * after.length > MOST_COMPARED
      ? firstThatFollow(before, after)
      : longestCommon(before, after)

  const pairs: RowPair[] = []
  let row = 0
  let place = 0

  for (const next of [
    ...equal,
    { before: before.length, after: after.length },
  ]) {
    while (row < next.before || place < next.after) {
      if (row < next.before && place < next.after) {
        pairs.push({ before: row, after: place })
      } else if (row < next.before) {
        pairs.push({ before: row })
      } else {
        pairs.push({ after: place })
      }

      row = Math.min(row + 1, next.before)
      place = Math.min(place + 1, next.after)
    }

    if (row < before.length && place < after.length) {
      pairs.push(next)
      row += 1
      place += 1
    }
  }

  return pairs
}
