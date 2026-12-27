// A table cell that holds several picks (a select column with `multiple`),
// such as P1.6's Source Requirement, stores them as one text,
// "SR-005, ER-006", so every screen and the PDF read it as it is.

const separator = ", "

// Each pick a cell holds, in order, once each.
export function picksOf(value: string | undefined): string[] {
  return [
    ...new Set(
      (value ?? "")
        .split(",")
        .map((pick) => pick.trim())
        .filter((pick) => pick !== "")
    ),
  ]
}

export function joinPicks(picks: string[]): string {
  return picks.join(separator)
}

// What an option of several tools' rows stores: its ID, before ": ", such as
// "SR-005" of "SR-005: The system shall…".
export function idOfOption(option: string): string {
  const at = option.indexOf(": ")

  return at === -1 ? option : option.slice(0, at)
}

// The option as the list shows it: an ID and its description.
export function describedOption(id: string, description: string): string {
  return `${id}: ${description}`
}

// What a pick of approved work that is no longer there reads.
export const REMOVED = "Removed"

// What a pick reads by its name (`showsNames`). Its code is never shown for one that
// approved work no longer has.
export const pickName = (
  {
    optionNames,
    optionsFromWork,
  }: { optionNames?: Record<string, string>; optionsFromWork?: unknown },
  pick: string
): string => optionNames?.[pick] ?? (optionsFromWork ? REMOVED : pick)

// The key of the PDF preview of the tool a picked ID came from, among a
// tool's previews, such as "specifications.sourceRequirement.SR-005".
export function pickPreviewKey(table: string, column: string, id: string) {
  return `${table}.${column}.${id}`
}
