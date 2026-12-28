import type { PlacedChapter } from "@/lib/thesis"

// What stands above or below something in a chapter: what it is and its own words.
export type Captioned = { kind: "table" | "figure"; words: string }

const names = { table: "Table", figure: "Figure" } as const

// The captions of a chapter's tables and figures, in order. Each kind counts from 1 in
// every chapter: "Table 1.2" in the chapter numbered 1, "Figure A.1" in the appendix, and
// only its words in a front chapter.
export function captionsOf(
  { kind: ofChapter, number }: Pick<PlacedChapter, "kind" | "number">,
  items: readonly Captioned[]
): string[] {
  const prefix = ofChapter === "appendix" ? "A" : number

  return items.map(({ kind, words }, index) => {
    if (prefix === undefined) {
      return words
    }

    const place = items
      .slice(0, index + 1)
      .filter((each) => each.kind === kind).length

    return `${names[kind]} ${prefix}.${place} ${words}`.trim()
  })
}
