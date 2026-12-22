import { z } from "zod"

import type { JsonObject } from "@/db/schema"

// RND.D1.2, KeyShot Stage Verification: the Lead Engineer checks the KeyShot
// scene against five quality gates before the final renders run.
export const STAGE_VERIFICATION = "RND.D1.2"

export const PASSED = "TRUE"

export const NOT_PASSED = "FALSE"

export const gateStatuses = [PASSED, NOT_PASSED]

// The five gates as the sheet lists them: SN, the gate and its threshold.
export const qualityGates = [
  [
    "1.1",
    "QC-GATE 1: Physical Immutability (BOM Finish Check)",
    "Digital textures and colors must exactly match engineering BOM spec Sheet.",
  ],
  [
    "1.2",
    "QC-GATE 2: Zero Geometric Artifacts (400% Zoom Pass)",
    "No jagged polygonal curves or face intersection z-fighting allowed.",
  ],
  [
    "1.3",
    "QC-GATE 3: Lens Reality Lock (50mm-85mm Focal Check)",
    "Focal length locked precisely between 50mm and 85mm to block distortion.",
  ],
  [
    "1.4",
    "QC-GATE 4: Computational Efficiency Verification",
    "Isolated 100% resolution region preview checked for pixel convergence.",
  ],
  [
    "1.5",
    "QC-GATE 5: Digital Asset Sovereignty (Source BIP Archive)",
    "BIP file systematically packaged with all custom texture links attached.",
  ],
] as const

export const RELEASE_APPROVED = "Release approved"

export const SYSTEM_LOCKED = "System locked - assign all gates"

const rows = z.array(z.record(z.string(), z.json()).catch({})).catch([])

// How many gates are passed, 0 to 5, and the release line: approved once
// every gate is.
export function verificationCells(values: JsonObject): JsonObject {
  const passed = rows
    .parse(values.gates)
    .filter((row) => row.status === PASSED).length

  return {
    verifiedSignals: passed,
    release: passed === qualityGates.length ? RELEASE_APPROVED : SYSTEM_LOCKED,
  }
}

// The release token stamped as the record locks, such as
// RND-PASS-20261222-4821: the lock day and a number from 1000 to 9999.
export function releaseToken(now: Date, random = Math.random()): string {
  const day = now.toISOString().slice(0, 10).replaceAll("-", "")
  const number = 1000 + Math.floor(random * 9000)

  return `RND-PASS-${day}-${number}`
}
