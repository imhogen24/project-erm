export const MOST_NAMED = 5

// "HAZ-06, HAZ-08": five at most, then how many more there are, and each once.
export function namedList(missing: readonly string[]): string {
  const names = [...new Set(missing)]
  const more = names.length - MOST_NAMED

  return `${names.slice(0, MOST_NAMED).join(", ")}${more > 0 ? ` and ${more} more` : ""}`
}

// What a check says is wrong: "Not verified yet: Gap Identified, 2. Buyer / Sponsor."
// It names five at most, then how many more there are, and each once.
export function namedProblem(
  says: string,
  missing: readonly string[]
): { problem?: string } {
  return missing.length === 0
    ? {}
    : { problem: `${says}: ${namedList(missing)}.` }
}
