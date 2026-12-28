import { describe, expect, it } from "vitest"

import { headingOf } from "@imhogen/ui/lib/headings"

describe("headingOf", () => {
  it("puts a title in capitals into sentence case", () => {
    expect(headingOf("EVALUATION CRITERIA")).toBe("Evaluation criteria")
    expect(headingOf("SYSTEM-BASED REQUIREMENTS TABLE")).toBe(
      "System-based requirements table"
    )
    expect(headingOf("INPUT / OUTPUT DEFINITION")).toBe(
      "Input / output definition"
    )
  })

  it("keeps the capital of a person's name", () => {
    expect(
      headingOf("System context & Pasteur's Quadrant framing diagram")
    ).toBe("System context & Pasteur's quadrant framing diagram")
  })

  it("leaves out the step code", () => {
    expect(headingOf("P2 — REVIEW SUMMARY")).toBe("Review summary")
    expect(headingOf("P3.1 — Establish the Transformation Process")).toBe(
      "Establish the transformation process"
    )
    expect(
      headingOf("P3a — Establish the Transformation Process Diagram")
    ).toBe("Establish the transformation process diagram")
  })

  it("keeps acronyms, numbers and single letters", () => {
    expect(
      headingOf(
        "P4 — Establish the TS(s)-Organ Structure - Investigate alternatives"
      )
    ).toBe("Establish the TS(s)-organ structure - investigate alternatives")
    expect(headingOf("Review Comments")).toBe("Review comments")
    expect(headingOf("Operation stages")).toBe("Operation stages")
    expect(headingOf("2.0 Context & reference material")).toBe(
      "2.0 Context & reference material"
    )
    expect(headingOf("Weighted Pugh Matrix")).toBe("Weighted Pugh matrix")
    expect(headingOf("Linked SID")).toBe("Linked SID")
    expect(headingOf("Benchtop PoC Rig")).toBe("Benchtop PoC rig")
  })
})
