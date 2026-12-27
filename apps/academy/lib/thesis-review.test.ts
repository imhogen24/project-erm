import { describe, expect, it } from "vitest"

import type { ChapterDecision, UsedSource } from "@/db/thesis-lists"

import {
  chapterMessages,
  limitationCode,
  ofAll,
  reviewOf,
  reviewTotals,
  type HandOver,
} from "./thesis-review"

const at = (day: number) => new Date(Date.UTC(2026, 11, day))

const TEXT = "Show the torsion derivation."

const part = (hash: string, code = "02B-P4.3:pugh"): UsedSource => ({
  code,
  workbook: "02B",
  hash,
})

const content = (hash: string, sources: UsedSource[] = []) => ({
  hash,
  sources,
})

const row = (
  number: number,
  contentHash: string,
  decision: ChapterDecision | null = null,
  more: Partial<HandOver> = {}
): HandOver => ({
  number,
  contentHash,
  sources: [],
  handedOverBy: "Yaa",
  handedOverAt: at(number),
  decision,
  comment: decision === "revisions" ? TEXT : null,
  decidedBy: decision && "Kwame",
  decidedAt: decision && at(number + 1),
  replacedAt: null,
  ...more,
})

const stands = (
  now: string | undefined,
  handOvers: HandOver[],
  isLeftOut = false
) => {
  const { status, review, comment } = reviewOf({
    content: now === undefined ? undefined : content(now),
    handOvers,
    isLeftOut,
  })

  return [status, review, comment]
}

describe("where a chapter stands", () => {
  const revisions = row(1, "a", "revisions")
  const approved = row(1, "a", "approved")

  it.each<
    [
      what: string,
      now: string | undefined,
      HandOver[],
      ReturnType<typeof stands>,
    ]
  >([
    ["no record", undefined, [], ["not_started", undefined, undefined]],
    ["never handed over", "a", [], ["drafting", undefined, undefined]],
    ["handed over", "a", [row(1, "a")], ["ready", "waiting", undefined]],
    [
      "handed over, then edited",
      "b",
      [row(1, "a")],
      ["drafting", undefined, undefined],
    ],
    ["revisions asked for", "a", [revisions], ["drafting", "revisions", TEXT]],
    [
      "revisions asked for, then edited",
      "b",
      [revisions],
      ["drafting", "revisions", TEXT],
    ],
    [
      "handed over again after revisions",
      "b",
      [revisions, row(2, "b")],
      ["ready", "waiting", undefined],
    ],
    [
      "handed over again, then edited",
      "c",
      [revisions, row(2, "b")],
      ["drafting", "revisions", TEXT],
    ],
    ["approved", "a", [approved], ["ready", "approved", undefined]],
    [
      "approved, then edited",
      "b",
      [approved],
      ["drafting", "changed", undefined],
    ],
    [
      "approved after revisions, then edited",
      "c",
      [revisions, row(2, "b", "approved")],
      ["drafting", "changed", undefined],
    ],
    [
      "revisions after an approval, whatever it says now",
      "a",
      [approved, row(2, "a", "revisions")],
      ["drafting", "revisions", TEXT],
    ],
    [
      "an older hand-over that another decision replaced",
      "b",
      [
        approved,
        row(2, "b", null, { replacedAt: at(4) }),
        row(3, "a", "revisions"),
      ],
      ["drafting", "revisions", TEXT],
    ],
    [
      "approved, edited and handed over, then changed back",
      "a",
      [approved, row(2, "b")],
      ["ready", "approved", undefined],
    ],
  ])("%s", (_, now, handOvers, expected) => {
    expect(stands(now, handOvers)).toEqual(expected)
    // The order the rows come in never matters.
    expect(stands(now, handOvers.toReversed())).toEqual(expected)
  })

  it("left out, whatever was said before", () => {
    expect(stands("a", [approved], true)).toEqual([
      "left_out",
      undefined,
      undefined,
    ])
  })

  it("says who and when of what counts", () => {
    const waits = row(2, "b")

    expect(
      reviewOf({ content: content("b"), handOvers: [revisions, waits] }).row
    ).toBe(waits)
    expect(
      reviewOf({ content: content("c"), handOvers: [revisions, waits] }).row
    ).toBe(revisions)
  })
})

describe("the phase that changed since an approval", () => {
  const changedIn = (then: UsedSource[], now: UsedSource[]) =>
    reviewOf({
      content: content("b", now),
      handOvers: [row(1, "a", "approved", { sources: then })],
    }).changedIn

  it("is named when a part the chapter uses reads differently", () => {
    expect(changedIn([part("1")], [part("2")])).toEqual(["02B"])
  })

  it("is not named for an edit of the team, also when it picks other parts", () => {
    expect(changedIn([part("1")], [part("1")])).toEqual([])
    expect(changedIn([part("1")], [])).toEqual([])
    expect(changedIn([], [part("1")])).toEqual([])
  })

  it("is named when a limitation came, went or changed", () => {
    const limitation = (hash: string): UsedSource => ({
      code: limitationCode("02F"),
      workbook: "02F",
      hash,
    })

    expect(changedIn([], [limitation("1")])).toEqual(["02F"])
    expect(changedIn([limitation("1")], [])).toEqual(["02F"])
    expect(changedIn([limitation("1")], [limitation("2")])).toEqual(["02F"])
    expect(changedIn([limitation("1")], [limitation("1")])).toEqual([])
  })
})

describe("the totals", () => {
  const times = <Item>(count: number, item: Item) =>
    Array.from({ length: count }, () => item)

  const approved = { status: "ready", review: "approved" } as const
  const waiting = { status: "ready", review: "waiting" } as const
  const drafting = { status: "drafting" } as const
  const leftOut = { status: "left_out" } as const
  const closed = { isClosed: true }
  const open = { isClosed: false }

  const shown = (...of: Parameters<typeof reviewTotals>) => {
    const totals = reviewTotals(...of)

    return [
      ofAll(totals.ready, totals.chapters),
      ofAll(totals.approved, totals.chapters),
      totals.open,
      ofAll(totals.closed, totals.points),
    ]
  }

  it("are those of the sheets' samples", () => {
    // Product design.
    expect(
      shown(
        [...times(6, approved), ...times(2, waiting), ...times(2, drafting)],
        [closed, closed, open, open]
      )
    ).toEqual(["8 / 10", "6 / 10", 2, "2 / 4"])
    // Process.
    expect(shown(times(10, approved), times(4, closed))).toEqual([
      "10 / 10",
      "10 / 10",
      0,
      "4 / 4",
    ])
    // Research with P6 and P7 skipped.
    expect(shown([...times(8, approved), ...times(2, leftOut)], [])).toEqual([
      "8 / 8",
      "8 / 8",
      0,
      "-",
    ])
  })

  it("count no chapter as approved that changed since", () => {
    expect(
      reviewTotals([{ status: "drafting", review: "changed" }], [])
    ).toMatchObject({ ready: 0, approved: 0 })
  })
})

it("says how many answers are missing", () => {
  expect(chapterMessages.unfinished(2)).toBe(
    "Finish the chapter first. 2 answers are missing or wrong."
  )
  expect(chapterMessages.unfinished(1)).toBe(
    "Finish the chapter first. 1 answer is missing or wrong."
  )
})
