import { idOfOption, picksOf } from "@imhogen/engine/fields/multi-pick"

export type StartsFrom = {
  column: string
  take:
    | "firstName"
    | { map: Record<string, string | number> }
    | { picked: string[] }
}

// The value a `startsFrom` column would hold now: the value its `map` gives
// the source's option, such as D6.5.4's Closed for a Pass or D7.3's
// quantity for the D7.1 part picked, or the description of the first
// picked described option, such as P5a.1's Name from the first function
// picked. Empty when nothing is picked, when the pick has no matching
// option yet, or for a `picked` start the page has not turned into a map.
export function startedValue(
  startsFrom: StartsFrom,
  sourceValue: string | undefined,
  options: string[]
): string | number {
  if (startsFrom.take !== "firstName") {
    return "map" in startsFrom.take
      ? (startsFrom.take.map[sourceValue ?? ""] ?? "")
      : ""
  }

  const first = picksOf(sourceValue)[0]

  if (!first) {
    return ""
  }

  const option = options.find((each) => idOfOption(each) === first)

  if (!option) {
    return ""
  }

  const at = option.indexOf(": ")

  return at === -1 ? option : option.slice(at + 2)
}
