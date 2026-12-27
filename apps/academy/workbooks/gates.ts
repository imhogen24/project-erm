import type { Workbook } from "@/db/workbook-list"
import type { Gate } from "@/lib/gate"
import { hasUnfinished } from "@/server/workbook-tools"

import { gate as gate02A } from "./02A/gate"
import { unfinishedGate as unfinishedGate02E } from "./02E/gate"
import { unfinishedGate as unfinishedGate04A } from "./04A/gate"

type GatesByWorkbook = Partial<Record<Workbook, Gate>>

// The gate at the end of each finished workbook's phase, one file per workbook.
const built: GatesByWorkbook = { "02A": gate02A }

// With the checks and the release list of a workbook that still misses screens,
// for development and tests only. The stage that finishes it moves them to its
// gate.
const unfinished: GatesByWorkbook = {
  "02E": unfinishedGate02E,
  "04A": unfinishedGate04A,
}

export const allGates: GatesByWorkbook = hasUnfinished
  ? { ...built, ...unfinished }
  : built
