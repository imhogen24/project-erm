import { getTool } from "@imhogen/engine/tools/registry"
import { describe, expect, it } from "vitest"

import type { AnsweredSuggestion } from "@/lib/ai-check"
import { screenAiCheckOf } from "@/lib/ai-checks"
import { whyNotAcceptScreen } from "@/lib/ai-suggestions-shown"
import {
  EVIDENCE_AND_PRIOR_ART,
  RESEARCH_AIMS,
  SEARCH_STRATEGY,
  SOURCE_SCREENING,
  SYNTHESIS_AND_GAPS,
} from "@/lib/tool-id"
import {
  checkedEvidence,
  checkedScreening,
  checkedSearch,
  literatureAnswers,
} from "@/scripts/db/seed-checked-evidence"
import { sampleInquiry } from "@/scripts/db/seed-inquiry"
import { sampleScreening } from "@/scripts/db/seed-literature"
import { proposalOf } from "@/server/ai-check/proposals"
import {
  changedScreens,
  changesEverywhere,
  noteAt,
  rulesOn,
  savedAs,
  type CellChange,
} from "@/server/ai-check/testing-rules"

const saved = {
  [RESEARCH_AIMS]: savedAs(RESEARCH_AIMS, sampleInquiry),
  [SEARCH_STRATEGY]: savedAs(SEARCH_STRATEGY, checkedSearch),
  [SOURCE_SCREENING]: savedAs(SOURCE_SCREENING, checkedScreening),
  [EVIDENCE_AND_PRIOR_ART]: savedAs(EVIDENCE_AND_PRIOR_ART, checkedEvidence),
}

const on = (toolId: string, ...changes: CellChange[]) =>
  rulesOn(toolId, changedScreens(saved, changes))

const answersFor = (toolId: string) =>
  literatureAnswers.find(([each]) => each === toolId)![1]

const LONGER =
  '("solar thermal" OR "solar collector") AND ("biomass" OR "palm kernel shell")'

const search = (
  value: string,
  { row = "QRY-06", quote = "solar thermal" } = {}
): AnsweredSuggestion => ({
  ...noteAt("more_search_words", ["searches", row, "query"], { quote }),
  mode: "change",
  cells: [{ cell: "query", value }],
})

describe("P3.1 Search & Keywords", () => {
  it("keeps a search with other words added", () => {
    expect(
      on(SEARCH_STRATEGY).leftOf(answersFor(SEARCH_STRATEGY))
    ).toMatchObject([
      { mode: "change", rowId: "QRY-06", cells: { query: LONGER } },
    ])
  })

  it.each([
    [
      "without a quoted word of the present one",
      '("solar collector" AND "biomass")',
    ],
    ["with an open bracket", '("solar thermal" OR "sun" AND "biomass"'],
    ["with an open quotation mark", '("solar thermal" OR "sun) AND "biomass"'],
    ["that only swaps AND for OR", '("solar thermal" OR "biomass")'],
    [
      "that excludes a word of the present one",
      '"solar thermal" NOT "biomass"',
    ],
    [
      "that excludes a new word",
      '("solar thermal" AND "biomass") NOT "cassava"',
    ],
  ])("drops one %s", (_, value) => {
    expect(on(SEARCH_STRATEGY).leftOf([search(value)])).toEqual([])
  })

  it("makes one with a new number a note", () => {
    expect(
      on(SEARCH_STRATEGY).leftOf([
        search('("solar thermal" OR "solar 7391") AND "biomass"'),
      ])
    ).toMatchObject([{ mode: "note", cells: {} }])
  })

  it("leaves a search that was run alone", () => {
    const executed = search(
      '("cassava" OR "manioc" OR "yuca") AND ("flash dryer" OR "pneumatic") AND "kinetics"',
      { row: "QRY-01", quote: "manioc" }
    )

    const query = noteAt("more_search_words", ["searches", "QRY-01", "query"], {
      quote: "manioc",
    })

    expect(on(SEARCH_STRATEGY).leftOf([executed, query])).toEqual([])
    // The same string is fine while the search is only planned.
    expect(
      on(SEARCH_STRATEGY, [
        SEARCH_STRATEGY,
        "searches",
        "QRY-01",
        { status: "Planned" },
      ]).leftOf([executed])
    ).toMatchObject([{ mode: "change" }])
  })

  it("can no longer be accepted once the search was run", () => {
    const { leftOf, rule } = on(SEARCH_STRATEGY)
    const [left] = leftOf([search(LONGER)])
    const proposal = proposalOf(getTool(SEARCH_STRATEGY), rule, left!)

    const run = changedScreens(saved, [
      [SEARCH_STRATEGY, "searches", "QRY-06", { status: "Executed" }],
    ])

    expect(proposal.columns).toHaveLength(1)
    expect(whyNotAcceptScreen(proposal, saved[SEARCH_STRATEGY])).toBeUndefined()
    expect(whyNotAcceptScreen(proposal, run[SEARCH_STRATEGY]!)).toBe(
      "This row was changed since."
    )
  })

  it("sends no date and no record count", () => {
    const { text } = on(SEARCH_STRATEGY)

    expect(text).toContain("OBJ-01")
    expect(text).not.toMatch(/2026-12-1|: found|: duplicates|: depth/)
  })
})

describe("P3.2 Source Screening Log", () => {
  const twice = (
    row: string,
    secondRow: string | null
  ): AnsweredSuggestion => ({
    ...noteAt("same_source_twice", ["sources", row, "title"], { quote: row }),
    secondRow,
  })

  it("finds the source with the same identifier itself", () => {
    expect(on(SOURCE_SCREENING).findings).toMatchObject([
      {
        kind: "same_source_twice",
        named: ["LIT-01", "LIT-11"],
        reason:
          "LIT-01 and LIT-11 have the same identifier: 10.1016/j.jfe.2021.",
      },
    ])
  })

  it("finds nothing in the ten sources of the sheet", () => {
    expect(
      rulesOn(SOURCE_SCREENING, {
        [SOURCE_SCREENING]: savedAs(SOURCE_SCREENING, sampleScreening),
      }).findings
    ).toEqual([])
  })

  it("gives each identifier a note of its own", () => {
    expect(
      on(
        SOURCE_SCREENING,
        [SOURCE_SCREENING, "sources", "LIT-07", { title: "Dryer EP3418669B1" }],
        [
          SOURCE_SCREENING,
          "sources",
          "LIT-08",
          { author: "ep, EP3418669 (2019)" },
        ]
      ).findings.map(({ reason }) => reason)
    ).toEqual([
      "LIT-01 and LIT-11 have the same identifier: 10.1016/j.jfe.2021.",
      "LIT-06, LIT-07 and LIT-08 have the same identifier: EP3418669.",
    ])
  })

  it("leaves out what the app found, and a source without another", () => {
    expect(
      on(SOURCE_SCREENING).leftOf([
        twice("LIT-01", "LIT-11"),
        twice("LIT-11", "LIT-01"),
        twice("LIT-02", null),
        twice("LIT-02", "LIT-07"),
      ])
    ).toMatchObject([{ mode: "note", rowId: "LIT-02", secondRowId: "LIT-07" }])
  })
})

describe("P3.3 Evidence & Prior Art", () => {
  it("keeps the two notes of the sample", () => {
    expect(
      on(EVIDENCE_AND_PRIOR_ART).leftOf(answersFor(EVIDENCE_AND_PRIOR_ART))
    ).toMatchObject([
      {
        mode: "note",
        rowId: "EVD-05",
        reason:
          "Give the value the source reports, with its unit and conditions.",
      },
      {
        mode: "note",
        rowId: "PAT-02",
        reason: "This is a legal opinion. Write only how it works.",
      },
    ])
  })

  it("says nothing about a row that is marked as a legal claim", () => {
    expect(
      on(EVIDENCE_AND_PRIOR_ART, [
        EVIDENCE_AND_PRIOR_ART,
        "priorArt",
        "PAT-02",
        { legalClaim: "Blocked (Legal Claim)" },
      ]).leftOf(answersFor(EVIDENCE_AND_PRIOR_ART))
    ).toMatchObject([{ rowId: "EVD-05" }])
  })

  it("sends the included sources only, and no status", () => {
    const { text } = on(EVIDENCE_AND_PRIOR_ART)

    expect(text).toContain("Aregbesola et al. (2021)")
    expect(text).not.toMatch(/LIT-09|LIT-11|Reviewed|Cite Verified/)
  })
})

it("changes only a scope and a planned search, whatever the AI answers", () => {
  const cellsOf = (toolId: string) => {
    const rules = on(toolId)

    return new Set(
      changesEverywhere(rules)
        // A word of the team in place of a number that is not theirs.
        .map((each) => ({
          ...each,
          cells: each.cells.map(({ cell, value }) => ({
            cell,
            value: value?.replace(/ 1$/, " cassava") ?? null,
          })),
        }))
        .flatMap((each) => rules.leftOf([each]))
        .flatMap(({ rowId, cells }) =>
          Object.keys(cells).map((cell) => `${rowId}.${cell}`)
        )
    )
  }

  expect([...cellsOf(SEARCH_STRATEGY)].toSorted()).toEqual([
    "QRY-06.query",
    "REV-01.scope",
    "REV-02.scope",
    "REV-03.scope",
    "REV-04.scope",
  ])
  expect([...cellsOf(SOURCE_SCREENING)]).toEqual([])
  expect([...cellsOf(EVIDENCE_AND_PRIOR_ART)]).toEqual([])
})

it("has no rules for Synthesis & Gaps", () => {
  expect(screenAiCheckOf(SYNTHESIS_AND_GAPS)).toBeUndefined()
})
