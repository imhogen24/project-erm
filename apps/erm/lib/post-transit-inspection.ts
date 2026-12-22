// D11.2, Post-Transit Inspection Log: on arrival, the Inventory Officer
// checks the machine for transport damage and the QA Officer approves it
// for installation.
export const POST_TRANSIT_INSPECTION = "D11.2"

export { NO, YES, yesNo } from "@/lib/routing-traveler"

export const INTACT = "Intact"

export const DAMAGED = "Damaged"

export const damageStatuses = [INTACT, DAMAGED]

// The four points the sheet starts the damage table on; the IO may reword
// them.
export const inspectionPoints = [
  "Structural Frame & Welds",
  "Paint & Cosmetic Coating",
  "Sensitive Electronics / Sensors",
  "Cables and Routing",
]
