// The lists every specification is written with, whichever workbook it is in and
// whichever result carries it into a linked project.

// F, S and W of a requirement and of a specification, as the lists name them.
export const PRIORITIES = {
  F: "Fixed (F)",
  S: "Strong (S)",
  W: "Wish (W)",
} as const

export const ederProperties = [
  "Pr1 Function",
  "Pr2 Func-Determ",
  "Pr3 Operational",
  "Pr4 Ergonomic",
  "Pr5 Safety/Reg",
  "Pr6 Mfg/Assy",
  "Pr7 Economic",
  "Pr8/9 EOL & Eco",
] as const

// How a target is met. What each one means is in docs/ACADEMY_STUDIOS/_.md.
export const AT_LEAST = "At least"

export const AT_MOST = "At most"

export const EXACTLY = "Exactly"

export const BETWEEN = "Between"

export const IS = "Is"

export const comparisons = [AT_LEAST, AT_MOST, EXACTLY, BETWEEN, IS] as const
