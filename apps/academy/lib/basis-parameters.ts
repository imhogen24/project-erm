import type { JsonValue } from "@imhogen/engine/db/schema"
import { z } from "zod"

// The six parameters of the design basis of a new line, with their units and the numbers
// each may hold: for 03C-P3.1, which has a fixed row for each, and for 04H-P8.3, which
// hands values for them on.

export const basisRows = [
  { id: "PDB-01", parameter: "Raw Feed Rate", unit: "kg/hr" },
  { id: "PDB-02", parameter: "Raw Feed Moisture Content", unit: "% WB" },
  { id: "PDB-03", parameter: "Target Product Moisture", unit: "% WB" },
  { id: "PDB-04", parameter: "Ambient Air & Feed Temperature", unit: "°C" },
  { id: "PDB-05", parameter: "Daily Operating Schedule", unit: "hrs/day" },
  {
    id: "PDB-06",
    parameter: "Ambient Thermal Heat Loss Factor",
    unit: "% of heat in",
  },
] as const

export type BasisId = (typeof basisRows)[number]["id"]

export type BasisRule = { allowed: z.ZodType<number>; message: string }

export const aboveZero: BasisRule = {
  allowed: z.number().gt(0),
  message: "Enter a number above 0.",
}

const percentage: BasisRule = {
  allowed: z.number().min(0).lt(100),
  message: "Enter 0 or more, and less than 100.",
}

const hoursADay: BasisRule = {
  allowed: z.number().gt(0).max(24),
  message: "Enter a number above 0, up to 24.",
}

// The temperature may be any number.
export const basisRules: Partial<Record<BasisId, BasisRule>> = {
  "PDB-01": aboveZero,
  "PDB-02": percentage,
  "PDB-03": percentage,
  "PDB-05": hoursADay,
  "PDB-06": percentage,
}

export const anyNumber = z.number()

// An empty cell is for the rule that it must be filled in.
export const isRefused = (
  rule: BasisRule | undefined,
  value: JsonValue | undefined
) =>
  rule !== undefined &&
  anyNumber.safeParse(value).success &&
  !rule.allowed.safeParse(value).success
