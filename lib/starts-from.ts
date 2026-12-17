import { idOfOption, picksOf } from "@/lib/multi-pick"

export type StartsFrom = {
  column: string
  take: "firstName" | { map: Record<string, string> }
}

// The value a `startsFrom` column would hold now: the value its `map` gives
// the source's option, such as D6.5.4's Closed for a Pass, or the
// description of the first picked described option, such as P5a.1's Name
// from the first function picked. Empty when nothing is picked, or when the pick has no
// matching option yet.
export function startedValue(
  startsFrom: StartsFrom,
  sourceValue: string | undefined,
  options: string[]
): string {
  if (startsFrom.take !== "firstName") {
    return startsFrom.take.map[sourceValue ?? ""] ?? ""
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
