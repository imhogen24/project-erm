// What the screens of 02F, their sums and their checks share. Data only, so a client
// file can read it too.

export const YES = "Yes"

export const NO = "No"

export const PENDING = "Pending"

export const PASS = "Pass"

export const FAIL = "Fail"

export const fidelityTiers = [
  "Alpha (Proof)",
  "Beta (Prod-Rep)",
  "Beta (COTS)",
  "Alpha/Beta",
] as const

export const makeBuyOptions = [
  "In-House Make",
  "Vendor Buy",
  "Hybrid Make/Buy",
] as const

export const KITTED = "Kitted"

export const kitStatuses = [KITTED, "Ordered", PENDING] as const

export const NOT_STARTED = "Not Started"

export const IN_PROGRESS = "In Progress"

export const COMPLETE = "Complete"

export const stepStatuses = [NOT_STARTED, IN_PROGRESS, COMPLETE] as const

export const MINOR = "Minor"

export const MAJOR = "Major"

export const CRITICAL = "Critical"

export const severities = [MINOR, MAJOR, CRITICAL] as const

export const OPEN = "Open"

export const CLOSED = "Closed"

export const CLEARED = "Cleared"

export const HOLD = "Hold"

export const POWER_ON_CLEARED = "Cleared for powered test"

export const POWER_ON_HOLD = "Hold power-on"

// What became of a test. The third, for one the team could not do, is NOT_RUN of
// lib/failed-tests.ts.
export const NOT_YET = "Not yet"

export const RUN = "Run"

// The fewest rows of each table. The log of deviations has none.
export const LEAST = {
  kits: 6,
  steps: 6,
  checks: 5,
  tests: 6,
} as const
