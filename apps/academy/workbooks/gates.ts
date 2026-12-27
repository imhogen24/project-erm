import type { Workbook } from "@/db/workbook-list"
import type { Gate } from "@/lib/gate"
import { hasUnfinished } from "@/server/workbook-tools"

import { gate as gate02A } from "./02A/gate"
import { unfinishedGate as unfinishedGate02B } from "./02B/gate"
import { unfinishedGate as unfinishedGate02E } from "./02E/gate"
import { unfinishedGate as unfinishedGate02F } from "./02F/gate"
import { gate as gate03A } from "./03A/gate"
import { unfinishedGate as unfinishedGate03C } from "./03C/gate"
import { unfinishedGate as unfinishedGate04A } from "./04A/gate"
import { unfinishedGate as unfinishedGate04E } from "./04E/gate"
import { unfinishedGate as unfinishedGate04F } from "./04F/gate"

type GatesByWorkbook = Partial<Record<Workbook, Gate>>

// The gate at the end of each finished workbook's phase, one file per workbook.
const built: GatesByWorkbook = { "02A": gate02A, "03A": gate03A }

// With the checks and the release list of a workbook that still misses screens,
// for development and tests only. The stage that finishes it moves them to its
// gate.
const unfinished: GatesByWorkbook = {
  "02B": unfinishedGate02B,
  "02E": unfinishedGate02E,
  "02F": unfinishedGate02F,
  "03C": unfinishedGate03C,
  "04A": unfinishedGate04A,
  "04E": unfinishedGate04E,
  "04F": unfinishedGate04F,
}

export const allGates: GatesByWorkbook = hasUnfinished
  ? { ...built, ...unfinished }
  : built
