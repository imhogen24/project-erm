import type { Workbook } from "@/db/workbook-list"
import type { Gate } from "@/lib/gate"
import { hasUnfinished } from "@/server/workbook-tools"

import { gate as gate02A } from "./02A/gate"
import { gate as gate02B } from "./02B/gate"
import { gate as gate02C } from "./02C/gate"
import { gate as gate02D } from "./02D/gate"
import { gate as gate02E } from "./02E/gate"
import { gate as gate02F } from "./02F/gate"
import { unfinishedGate as unfinishedGate02G } from "./02G/gate"
import { gate as gate03A } from "./03A/gate"
import { gate as gate03B } from "./03B/gate"
import { gate as gate03C } from "./03C/gate"
import { gate as gate03D } from "./03D/gate"
import { gate as gate03E } from "./03E/gate"
import { gate as gate03F } from "./03F/gate"
import { gate as gate03G } from "./03G/gate"
import { unfinishedGate as unfinishedGate03H } from "./03H/gate"
import { gate as gate04A } from "./04A/gate"
import { gate as gate04B } from "./04B/gate"
import { gate as gate04C } from "./04C/gate"
import { gate as gate04D } from "./04D/gate"
import { gate as gate04E } from "./04E/gate"
import { gate as gate04F } from "./04F/gate"
import { unfinishedGate as unfinishedGate04G } from "./04G/gate"
import { unfinishedGate as unfinishedGate04H } from "./04H/gate"

type GatesByWorkbook = Partial<Record<Workbook, Gate>>

// The gate at the end of each finished workbook's phase, one file per workbook.
const built: GatesByWorkbook = {
  "02A": gate02A,
  "02B": gate02B,
  "02C": gate02C,
  "02D": gate02D,
  "02E": gate02E,
  "02F": gate02F,
  "03A": gate03A,
  "03B": gate03B,
  "03C": gate03C,
  "03D": gate03D,
  "03E": gate03E,
  "03F": gate03F,
  "03G": gate03G,
  "04A": gate04A,
  "04B": gate04B,
  "04C": gate04C,
  "04D": gate04D,
  "04E": gate04E,
  "04F": gate04F,
}

// With the checks and the release list of a workbook that still misses screens,
// for development and tests only. The stage that finishes it moves them to its
// gate.
const unfinished: GatesByWorkbook = {
  "02G": unfinishedGate02G,
  "03H": unfinishedGate03H,
  "04G": unfinishedGate04G,
  "04H": unfinishedGate04H,
}

export const allGates: GatesByWorkbook = hasUnfinished
  ? { ...built, ...unfinished }
  : built
