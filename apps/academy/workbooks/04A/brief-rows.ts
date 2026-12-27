export const PASSED = "Passed"

export const FAILED = "Failed"

// The four parts of the phase the brief sums up. The other cells are worked out in
// brief.ts. The sheet's fifth row, about the next phase, is on the phase page.
export const briefRows = [
  { section: "Problem & Bias Filter", source: "P1.1", owner: "PL / DE" },
  { section: "Stakeholders & Boundaries", source: "P1.2", owner: "PL / DE" },
  {
    section: "Objectives & Research Questions",
    source: "P1.3",
    owner: "DE / AN",
  },
  { section: "Stakeholder Walkthrough", source: "P1.4", owner: "PL" },
]
