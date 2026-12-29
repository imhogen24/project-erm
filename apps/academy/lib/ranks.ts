// The rank of each number: 1 and how many are higher. Equal numbers share one.
export function ranksOf(
  values: readonly number[]
): ReadonlyMap<number, number> {
  const ranks = new Map<number, number>()

  for (const [index, value] of values
    .toSorted((one, other) => other - one)
    .entries()) {
    if (!ranks.has(value)) {
      ranks.set(value, index + 1)
    }
  }

  return ranks
}
