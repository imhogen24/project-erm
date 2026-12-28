// What a supervisor decides about a test plan.
export const planDecisions = ["approved", "changes"] as const

export type PlanDecision = (typeof planDecisions)[number]
