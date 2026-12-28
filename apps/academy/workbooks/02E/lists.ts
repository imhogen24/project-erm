// The lists and thresholds shared by the screens of 02E (Parts list and drawings),
// their live values and their gate checks.

export const LEAST = {
  parts: 18,
  nodes: 15,
  drawings: 8,
  checks: 6,
} as const

export const assyLevels = ["L1", "L2", "L3", "L4"] as const

export const makeBuyOptions = ["Make", "Buy"] as const

export const MAKE = "Make"

export const BUY = "Buy"

export const YES = "Yes"

export const NO = "No"

export const TOP_PARENT = "-"

export const NOTHING = "-"

export const MAX_LEVEL = 4
