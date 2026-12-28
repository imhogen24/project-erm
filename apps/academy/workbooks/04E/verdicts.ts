// The four verdicts of P5.4, shared by the screen, its checks, the gate and the seed.

export const FEASIBLE = "Feasible"

export const CONDITIONALLY_FEASIBLE = "Conditionally Feasible"

export const NOT_FEASIBLE = "Not Currently Feasible"

export const TOO_LITTLE_EVIDENCE = "Insufficient Evidence to Conclude"

export const VERDICTS = [
  FEASIBLE,
  CONDITIONALLY_FEASIBLE,
  NOT_FEASIBLE,
  TOO_LITTLE_EVIDENCE,
] as const
