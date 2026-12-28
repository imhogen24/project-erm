import { listTools } from "@imhogen/engine/tools/registry"
import { describe, expect, it } from "vitest"

import { gateProblems, THESIS_PAGE, type ThesisSummary } from "@/lib/gate"
import { gateOf } from "@/lib/gates"
// The tools, before the gates are checked against them.
import "@/lib/tools"

import { withStarts } from "@/server/limits/read-limits"

import { thesisChecks } from "./thesis-checks"

const LAST = ["02G", "03H", "04H"] as const

const chapters = (approved: number, all = 10) =>
  Array.from({ length: all }, (_, index) => ({
    id: `CH-${String(index + 1).padStart(2, "0")}`,
    isApproved: index < approved,
  }))

const points = (closed: number, all: number) =>
  Array.from({ length: all }, (_, index) => ({
    id: `FB-${String(index + 1).padStart(2, "0")}`,
    isClosed: index < closed,
  }))

const limits = withStarts({})

const run = (thesis: ThesisSummary) =>
  thesisChecks.map(({ id, needed, run: check }) => ({
    id,
    needed: needed(limits, { thesis }),
    ...check({ records: {}, limits, thesis }),
  }))

describe("the checks of a thesis", () => {
  it("fail with what is missing, as in the sheet of product design", () => {
    expect(run({ chapters: chapters(6), feedback: points(2, 4) })).toEqual([
      {
        id: "T-1",
        needed: "10 / 10 approved",
        found: "6 / 10 approved",
        problem: "Not approved yet: CH-07, CH-08, CH-09 and CH-10.",
      },
      {
        id: "T-2",
        needed: "0 open",
        found: "2 open",
        problem: "Still open: FB-03 and FB-04.",
      },
    ])
  })

  it("pass once every needed chapter is approved and every point closed", () => {
    expect(run({ chapters: chapters(8, 8), feedback: [] })).toEqual([
      { id: "T-1", needed: "8 / 8 approved", found: "8 / 8 approved" },
      { id: "T-2", needed: "0 open", found: "0 open" },
    ])
  })

  it("name five, and then how many more", () => {
    expect(
      run({ chapters: chapters(2), feedback: points(0, 7) }).map(
        ({ problem }) => problem
      )
    ).toEqual([
      "Not approved yet: CH-03, CH-04, CH-05, CH-06, CH-07 and 3 more.",
      "Still open: FB-01, FB-02, FB-03, FB-04, FB-05 and 2 more.",
    ])
  })

  it("never pass without a chapter", () => {
    expect(run({ chapters: [], feedback: [] })[0]!.problem).toBe(
      "There are no chapters yet."
    )
  })
})

describe("the gate of a last phase", () => {
  it.each(LAST)("of %s ends in both, about the page Thesis", (workbook) => {
    expect(
      gateOf(workbook)
        .checks.slice(-2)
        .map(({ id, screen }) => [id, screen])
    ).toEqual([
      ["T-1", THESIS_PAGE],
      ["T-2", THESIS_PAGE],
    ])
    expect(gateProblems({ [workbook]: gateOf(workbook) }, listTools())).toEqual(
      []
    )
  })

  it("is the only one that may name that page", () => {
    const gate = { checks: thesisChecks, releases: [], signsFor: {} }

    expect(gateProblems({ "02F": gate }, listTools())).toEqual([
      "02F T-1 names no screen: thesis",
      "02F T-2 names no screen: thesis",
    ])
  })
})
