import { DIMENSIONAL_AUDIT } from "@/lib/dimensional-audit"
import { LOAD_FUNCTION_TEST } from "@/lib/load-function-test"
import { VISUAL_INSPECTION } from "@/lib/visual-inspection"

// D9.7, Final QA Release Certificate: the proof the unit passed quality
// control, filled from the latest run of each inspection and the NCRs.
export const RELEASE_CERTIFICATE = "D9.7"

export { NO, YES, yesNo } from "@/lib/routing-traveler"

export const NOT_APPLICABLE = "N/A"

export const PASS = "PASS"

export const WAIVED = "WAIVED"

export const OPEN = "Open"

export const verificationStatuses = [PASS, WAIVED, OPEN]

// The three inspections the certificate needs, in the sheet's order.
export const requiredDocuments = [
  { tool: VISUAL_INSPECTION, document: "Visual & Surface Inspection Log" },
  { tool: DIMENSIONAL_AUDIT, document: "Dimensional Audit Report (GD&T)" },
  { tool: LOAD_FUNCTION_TEST, document: "Load & Function Test Report" },
]

export const STATEMENT =
  "By signing below, the Quality Department confirms this unit meets all engineering specifications, and is cleared to leave the facility, is safe for operation"
