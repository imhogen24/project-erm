export const MOST_NAMED = 5

// What a check says is wrong: "Not verified yet: Gap Identified, 2. Buyer / Sponsor."
// It names five at most, then how many more there are, and each once.
export function namedProblem(
  says: string,
  missing: readonly string[]
): { problem?: string } {
  const names = [...new Set(missing)]
  const more = names.length - MOST_NAMED
  const named = names.slice(0, MOST_NAMED).join(", ")

  return names.length === 0
    ? {}
    : { problem: `${says}: ${named}${more > 0 ? ` and ${more} more` : ""}.` }
}
