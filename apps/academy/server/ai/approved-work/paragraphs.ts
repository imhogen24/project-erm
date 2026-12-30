import { rowName, type ApprovedRow } from "./rows"
import { isBackedBy, isId, tokensOf, type Tokens } from "./tokens"

// The check of what the AI wrote from approved work, one paragraph at a time, and the
// sources the app writes under each. Pure, and the same whatever the text is for.

export type AiParagraph = { text: string; sources: string[] }

export type SourcedParagraph = { text: string; rows: ApprovedRow[] }

const read = new WeakMap<ApprovedRow, Tokens>()

// Its name, its labels and its values, worked-out ones too.
function tokensOfRow(row: ApprovedRow): Tokens {
  const known = read.get(row)

  if (known) {
    return known
  }

  const found = tokensOf(
    [
      rowName(row),
      ...row.cells.flatMap(({ label, value }) => [label, value]),
    ].join("\n")
  )

  read.set(row, found)

  return found
}

export const isBackedByRows = (text: string, rows: readonly ApprovedRow[]) =>
  isBackedBy(text, rows.map(tokensOfRow))

// The latest screen of the route first, and the rows of a screen in its own order.
const inOrder = (one: ApprovedRow, other: ApprovedRow) =>
  other.at[0] - one.at[0] || other.at[1] - one.at[1] || one.at[2] - other.at[2]

// "P6.3 TST-01, TST-02; P1.6 DS-001, DS-022", each row once.
export function sourcesOf(rows: readonly ApprovedRow[]): string {
  const byScreen = new Map<string, Set<string>>()

  for (const { screen, label } of rows.toSorted(inOrder)) {
    byScreen.set(screen, (byScreen.get(screen) ?? new Set()).add(label))
  }

  return [...byScreen]
    .map(([screen, labels]) => `${screen} ${[...labels].join(", ")}`)
    .join("; ")
}

// Brackets, with others inside them once, as a title may have some.
const brackets = /\s*\(((?:[^()]|\([^()]*\))*)\)/g

// "P6.3", "P4.4-4.5", "P5a.1-2", "S02.3.3" or a phase alone, then what is named on it.
const onScreen = /^\s*([A-Z]\d+[\w.-]*)\s+(.+)$/

// Takes out the brackets in which the AI wrote sources itself: every group names a
// screen, and an ID or a row of that screen after it.
export function withoutOwnSources(
  text: string,
  rows: Iterable<ApprovedRow>
): string {
  const named = [...rows]

  const isGroup = (group: string) => {
    const [, screen, rest = ""] = onScreen.exec(group) ?? []

    return (
      screen !== undefined &&
      (isId(rest.split(",")[0]!) ||
        named.some(
          (row) => row.screen === screen && rest.startsWith(row.label)
        ))
    )
  }

  return text.replace(brackets, (whole, inside: string) =>
    inside.split(";").every(isGroup) ? "" : whole
  )
}

// One line, without the marks nobody sees.
export const oneLine = (text: string) =>
  text
    .replace(/\p{Cf}/gu, "")
    .replace(/[\p{Cc}\s]+/gu, " ")
    .trim()

// The texts that rest on rows that were sent, each in one line and with those rows in the
// order of the route. The rest is dropped.
export function backedParagraphs(
  paragraphs: readonly AiParagraph[],
  rowByKey: ReadonlyMap<string, ApprovedRow>
): SourcedParagraph[] {
  return paragraphs.flatMap(({ text, sources }) => {
    const rows = [...new Set(sources)].flatMap(
      (key) => rowByKey.get(key.trim()) ?? []
    )

    const said = oneLine(withoutOwnSources(oneLine(text), rowByKey.values()))

    return said === "" || rows.length === 0 || !isBackedByRows(said, rows)
      ? []
      : [{ text: said, rows: rows.toSorted(inOrder) }]
  })
}

// The same with the sources of each, which the app writes at its end.
export const sourcedParagraphs = (
  paragraphs: readonly AiParagraph[],
  rowByKey: ReadonlyMap<string, ApprovedRow>
): SourcedParagraph[] =>
  backedParagraphs(paragraphs, rowByKey).map(({ text, rows }) => ({
    text: `${text} (${sourcesOf(rows)})`,
    rows,
  }))

// The sources of a text in at most so many characters. They end after the last one that
// fits, with how many more there are.
export function shortSourcesOf(
  rows: readonly ApprovedRow[],
  longest: number
): string {
  const each = new Map(
    rows.toSorted(inOrder).map((row) => [rowName(row), row] as const)
  )

  const all = [...each.values()]

  for (let count = all.length; count > 0; count -= 1) {
    const more = all.length - count
    const rest = more > 0 ? ` and ${more} more` : ""
    const written = `${sourcesOf(all.slice(0, count))}${rest}`

    if (written.length <= longest) {
      return written
    }
  }

  // The name of the first alone is longer than that.
  return `${sourcesOf(all)
    .slice(0, longest - 1)
    .trimEnd()}…`
}
