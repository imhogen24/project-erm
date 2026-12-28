// What the screens of 02D, their sums and their checks share. Data only, so a client
// file can read it too.

export const YES = "Yes"

export const NO = "No"

export const PASS = "Pass"

export const FAIL = "Fail"

export const REFINE_MESH = "Refine mesh"

export const INVESTIGATE = "Investigate"

// What a cell the app works out says while there is nothing to say.
export const NOTHING = "-"

export const MODAL = "Modal"

export const HARMONIC = "Harmonic"

export const methods = [
  "Static",
  "Fatigue",
  MODAL,
  HARMONIC,
  "Thermal",
  "Tipping",
] as const

// The analyses that look at how a part vibrates, so its first mode counts.
export const vibrationMethods: readonly string[] = [MODAL, HARMONIC]

export const CLOSED = "Closed — Pass"

export const PENDING = "Re-Run Pending"

export const OPEN = "Open"

export const reRunStatuses = [CLOSED, PENDING, OPEN] as const

// The fewest rows of each table.
export const LEAST = {
  materials: 6,
  cases: 6,
  mesh: 5,
  parity: 5,
  hotspots: 3,
} as const
