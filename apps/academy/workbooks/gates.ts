import type { Workbook } from "@/db/workbook-list"
import type { Gate } from "@/lib/gate"
import { hasUnfinished } from "@/server/workbook-tools"

import {
  gate as gate02A,
  unfinishedGate as unfinishedGate02A,
} from "./02A/gate"
import { unfinishedGate as unfinishedGate04E } from "./04E/gate"
import { unfinishedGate as unfinishedGate04F } from "./04F/gate"

type GatesByWorkbook = Partial<Record<Workbook, Gate>>

// The gate at the end of each workbook's phase, one file per workbook. The stage
// that builds a workbook adds its own here.
const built: GatesByWorkbook = { "02A": gate02A }

// With the checks and the release list of a workbook that still misses screens,
// for development and tests only. The stage that finishes it moves them to its
// gate.
const unfinished: GatesByWorkbook = {
  "02A": unfinishedGate02A,
  "04E": unfinishedGate04E,
  "04F": unfinishedGate04F,
}

export const allGates: GatesByWorkbook = hasUnfinished
  ? { ...built, ...unfinished }
  : built
