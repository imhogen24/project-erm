import type { Role } from "@/db/schema"

export const FINAL_OPERATIONAL_AUDIT = "D12.4"

export { NO, YES, yesNo } from "@/lib/routing-traveler"

export const PASS = "Pass"

export const FAIL = "Fail"

export const passFail = [PASS, FAIL]

export const auditFormats = ["On-Site", "Virtual"]

export const wearAreas = [
  "Operator Comfort / Usability",
  "Visible Wear & Tear (30 Days)",
  "Maintenance Compliance",
]

export const qaRoles: Role[] = ["QA"]
