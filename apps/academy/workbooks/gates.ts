import type { Workbook } from "@/db/workbook-list"
import type { Gate } from "@/lib/gate"
import { hasSamples } from "@/server/workbook-tools"

import { gate as gate02A, sampleGate as sampleGate02A } from "./02A/gate"

type GatesByWorkbook = Partial<Record<Workbook, Gate>>

// The gate at the end of each workbook's phase, one file per workbook. The stage
// that builds a workbook adds its own here.
const built: GatesByWorkbook = { "02A": gate02A }

// With the checks and the release list of the sample screens, for development
// and tests only. The stage that builds a workbook deletes its samples.
const samples: GatesByWorkbook = { "02A": sampleGate02A }

export const allGates: GatesByWorkbook = hasSamples
  ? { ...built, ...samples }
  : built
