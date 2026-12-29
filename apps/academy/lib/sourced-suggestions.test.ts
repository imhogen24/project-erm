import { describe, expect, it } from "vitest"

import { phaseOfRoute, routes } from "@/lib/project-routes"
import {
  draftedPhasesLine,
  draftedSectionsLabel,
  formatSourceText,
  notMentionedLimitations,
  sameHeading,
  sourcedSuggestionMessages,
  whyNotAcceptSection,
} from "@/lib/sourced-suggestions"
import { chaptersOf, draftedChapter } from "@/lib/thesis"

describe("draftedPhasesLine", () => {
  it("names all phases when the chapter is about the whole project", () => {
    expect(draftedPhasesLine([])).toBe(
      "The approved work of all phases is sent to Anthropic, an AI service."
    )
  })

  it("names one phase as the app names it", () => {
    const p6 = phaseOfRoute("AC-PD", "02F")!

    expect(draftedPhasesLine([p6])).toBe(
      "The approved work of P6 Prototype and tests is sent to Anthropic, an AI service."
    )
  })

  it("joins two or more phases with commas and 'and'", () => {
    const p1 = phaseOfRoute("AC-PR-A", "03A")!
    const p2 = phaseOfRoute("AC-PR-A", "03B")!
    const p6 = phaseOfRoute("AC-PR-A", "03F")!

    expect(draftedPhasesLine([p1, p2])).toBe(
      "The approved work of P1 Map the current process and P2 Capacity and bottleneck is sent to Anthropic, an AI service."
    )
    expect(draftedPhasesLine([p1, p2, p6])).toBe(
      "The approved work of P1 Map the current process, P2 Capacity and bottleneck and P6 Layout and simulation is sent to Anthropic, an AI service."
    )
  })
})

describe("which chapters have a draft across all routes", () => {
  it("has drafts on CH-02 to CH-09 for product design, not CH-01 or CH-10", () => {
    const drafted = chaptersOf("02G")
      .filter(({ toolId }) => draftedChapter(toolId) !== undefined)
      .map(({ id }) => id)

    expect(drafted).toEqual([
      "CH-02",
      "CH-03",
      "CH-04",
      "CH-05",
      "CH-06",
      "CH-07",
      "CH-08",
      "CH-09",
    ])
  })

  it("has drafts on CH-01 to CH-08 for process routes, not CH-09 or CH-10", () => {
    const drafted = chaptersOf("03H")
      .filter(({ toolId }) => draftedChapter(toolId) !== undefined)
      .map(({ id }) => id)

    expect(drafted).toEqual([
      "CH-01",
      "CH-02",
      "CH-03",
      "CH-04",
      "CH-05",
      "CH-06",
      "CH-07",
      "CH-08",
    ])
  })

  it("has drafts on CH-01 to CH-09 for research, not CH-10", () => {
    const drafted = chaptersOf("04H")
      .filter(({ toolId }) => draftedChapter(toolId) !== undefined)
      .map(({ id }) => id)

    expect(drafted).toEqual([
      "CH-01",
      "CH-02",
      "CH-03",
      "CH-04",
      "CH-05",
      "CH-06",
      "CH-07",
      "CH-08",
      "CH-09",
    ])
  })
})

describe("draftedSectionsLabel", () => {
  it("uses singular for 1 and plural for 2+", () => {
    expect(draftedSectionsLabel(1)).toBe("1 section")
    expect(draftedSectionsLabel(2)).toBe("2 sections")
  })
})

describe("whyNotAcceptSection", () => {
  it("checks approved work changed first, then heading with text, then row gone or renamed", () => {
    const sections = [{ heading: "Emergency stop", text: "Stopped in 2.3 s." }]

    expect(
      whyNotAcceptSection(
        { heading: "Emergency stop", rowId: "Missing row", sourcesChanged: true },
        sections
      )
    ).toBe(sourcedSuggestionMessages.approvedChanged)

    expect(
      whyNotAcceptSection(
        {
          heading: "  EMERGENCY   stop ",
          rowId: "Missing row",
          sourcesChanged: false,
        },
        sections
      )
    ).toBe(sourcedSuggestionMessages.alreadyThere)

    expect(
      whyNotAcceptSection(
        { heading: "Other", rowId: "Emergency brake", sourcesChanged: false },
        sections
      )
    ).toBe(sourcedSuggestionMessages.rowChanged)
  })

  it("allows an empty target section when its heading matches ignoring case and spaces", () => {
    expect(sameHeading("  Emergency   STOP ")).toBe("emergency stop")
    expect(
      whyNotAcceptSection(
        {
          heading: "Emergency stop",
          rowId: "Emergency stop",
          sourcesChanged: false,
        },
        [{ heading: "  EMERGENCY   stop ", text: "" }]
      )
    ).toBeUndefined()
  })

  it("allows a new section when no section with that heading has text", () => {
    expect(
      whyNotAcceptSection(
        {
          heading: "Tests against the specification",
          rowId: null,
          sourcesChanged: false,
        },
        [{ heading: "Emergency stop", text: "" }]
      )
    ).toBeUndefined()
  })
})

describe("notMentionedLimitations", () => {
  const p5 = routes["AC-RD"].phases.find(({ workbook }) => workbook === "04E")!
  const p6 = routes["AC-PD"].phases.find(({ workbook }) => workbook === "02F")!
  const p7 = routes["AC-RD"].phases.find(({ workbook }) => workbook === "04G")!

  const limitations = {
    tests: [
      {
        phase: p6,
        tests: [
          {
            id: "TST-06",
            name: "Washdown seal",
            kind: "Performance" as const,
            needed: "No ingress",
            found: "Minor drip",
            why: "Gasket lip pinched",
            next: "Replace gasket",
            screen: { toolId: "02F-P6.3", name: "Test vs Spec & ECO" },
          },
        ],
      },
    ],
    results: [
      {
        phase: p5,
        key: "not_feasible" as const,
        result: "Not feasible",
        reason: "Payback exceeds cap.",
      },
    ],
    skipped: [p7],
  }

  it("lists every failed test, bad result and skipped phase missing from sources", () => {
    expect(notMentionedLimitations(limitations, new Set(["P6.3 TST-01"]))).toEqual([
      "TST-06",
      "P5 Feasibility (Not feasible)",
      "P7 Proof of concept (Skipped)",
    ])
  })

  it("omits items that appear in the sources", () => {
    expect(
      notMentionedLimitations(
        limitations,
        new Set(["P6.3 TST-06", "P5 result", "P7 skipped"])
      )
    ).toEqual([])
  })
})

describe("formatSourceText", () => {
  it("omits a redundant leading ID cell and avoids double full stops", () => {
    expect(
      formatSourceText("P6.3 TST-01", [
        { label: "Test ID", value: "TST-01" },
        {
          label: "Test / Performance Metric",
          value: "Peeling Efficiency (Fresh Tubers)",
        },
        { label: "Source Req", value: "Peel cassava tubers continuously." },
        { label: "Complete?", value: "Complete" },
      ])
    ).toBe(
      "Test / Performance Metric: Peeling Efficiency (Fresh Tubers). Source Req: Peel cassava tubers continuously. Complete?: Complete"
    )
  })

  it("keeps a single-cell source untouched", () => {
    expect(
      formatSourceText("P1.1 Problem Statement", [
        { label: "Problem Statement", value: "Peeling is slow." },
      ])
    ).toBe("Problem Statement: Peeling is slow.")
  })
})
