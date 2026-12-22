// D9.5, Non-Conformance Report: the formal record of a failed inspection
// line, raised by the app when a D9.2, D9.3 or D9.4 run locks with it.
export const NCR = "D9.5"

export { NO, YES, yesNo } from "@/lib/routing-traveler"

export const CRITICAL = "CRITICAL"

export const MAJOR = "MAJOR"

export const ncrSeverities = [CRITICAL, MAJOR, "MINOR"]

export const REWORK = "REWORK"

export const REPAIR = "REPAIR"

export const SCRAP = "SCRAP & REBUILD"

export const USE_AS_IS = "USE AS-IS (Requires Client Waiver)"

// The decisions that send the part back to the shop floor on a D9.6.
export const fixes = [REWORK, REPAIR, SCRAP]

export const decisions = [...fixes, USE_AS_IS]
