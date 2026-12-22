// D11.3, Site Acceptance & Training Record: at the client's site the Field
// Engineer walks the client through the machine and trains their
// operators, and the client accepts it.
export const SITE_ACCEPTANCE = "D11.3"

export { NO, YES, yesNo } from "@/lib/routing-traveler"

export const COMPLETED = "Completed"

export const RETRAIN = "Requires Re-training"

export const trainingStatuses = [COMPLETED, RETRAIN]

// The four features the sheet starts the walkthrough on; the Field
// Engineer may reword them and add more.
export const walkthroughFeatures = [
  "Safe Power-On & Initialization Sequence",
  "Loading / Unloading Procedures",
  "Emergency Stop (E-Stop) & Safety Interlocks",
  "Routine Maintenance & Cleaning Points",
]

export const trainingNote =
  "By signing below, the client's operators acknowledge they have been trained by IMHOGEN personnel on the safe and correct operation of this equipment according to the provided User Manual."
