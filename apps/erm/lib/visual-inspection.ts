// D9.2, Visual Inspection Log: the QA Officer looks over the finished
// unit's surfaces, run after run until it passes.
export const VISUAL_INSPECTION = "D9.2"

export { FAIL, PASS, passOrFail } from "@/lib/qa-checklist"

export { NO, YES, yesNo } from "@/lib/routing-traveler"

export const HIGH = "High"

export const NOT_APPLICABLE = "N/A"

export const severities = [HIGH, "Med", "Low", NOT_APPLICABLE]

export const methods = ["Visual", "Tactile"]

export const ncrAnswers = ["Yes", "No", NOT_APPLICABLE]

// The sheet's five 2.0 checks.
export const surfaceChecks = [
  "Sharp Edges & Burrs (Handling Safety)",
  "Weld Spatter & Slag Removal",
  "Coating & Paint Uniformity",
  "Component Cleanliness (No grease/debris)",
  "Safety Labels & Warnings Applied",
].map((parameter) => ({ parameter }))
