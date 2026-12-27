// What Concept Synthesis (P4.2) and Believe & Pugh (P4.3) fix, and what the rules that
// judge the concepts (lib/concept-choice.ts) share with them.

export const MEETS = { yes: "Yes", partial: "Partial", no: "No" } as const

export const LEAST_CONCEPTS = 3

export const LEAST_CRITERIA = 5

export const LEAST_RISKS = 4

export const believeCriteria = [
  "Does the concept satisfy all Fixed (F) customer specs?",
  "Is the physical transformation principle scientifically proven?",
  "Are material & energy flows balanced without bottlenecks?",
  "Is local workshop fabrication (welding/lathe) feasible?",
  "Does unit BOM cost stay within student prototype budget?",
  "Are food-grade hygiene & washdown interfaces achievable?",
  "Are operator safety & <=3 s stop safeguards straightforward?",
  "Are COTS parts (motor, bearings, belts) locally stocked?",
] as const

export const CLOSED = "Closed"

export const OPEN = "Open"

export const WINNER = "Winner"
