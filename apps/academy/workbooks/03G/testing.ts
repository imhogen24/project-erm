import type { JsonObject } from "@imhogen/engine/db/schema"

import { tableOf, type GateWork } from "@/lib/gate"
import { startingLimits } from "@/lib/project-limits"
import { PARAMS_AND_SAFETY, SCOPE_AND_TWI, SOP_RELEASE } from "@/lib/tool-id"
import { sampleControlLimits } from "@/scripts/db/seed-controls"
import { sampleHazop } from "@/scripts/db/seed-hazop"
import { sampleInstruments } from "@/scripts/db/seed-instruments"
import {
  existingParamsAndSafety,
  existingScopeAndTwi,
  sampleParamsAndSafety,
  sampleScopeAndTwi,
  sampleSopRelease,
} from "@/scripts/db/seed-standard-work"

// The sample of 03G for the tests of its pure functions, with the IDs a save gives and
// what the phase holds of P5.

const withIds = (
  payload: JsonObject,
  prefixes: Readonly<Record<string, string>>
): JsonObject => ({
  ...payload,
  ...Object.fromEntries(
    Object.entries(prefixes).map(([table, prefix]) => [
      table,
      tableOf(payload, table).map((row, index) => ({
        ...row,
        id: `${prefix}-${String(index + 1).padStart(2, "0")}`,
      })),
    ])
  ),
})

const scopeIds = { sops: "SOP", steps: "TWI" }

const settingIds = { parameters: "PRM", safety: "SAF" }

const controls = withIds(sampleControlLimits, { variables: "CTL" })

const hazop = withIds(sampleHazop, { hazards: "HAZ" })

export const ofP5: JsonObject = {
  variables: controls.variables!,
  instruments: sampleInstruments.instruments!,
  hazards: hazop.hazards!,
}

export const scope = withIds(sampleScopeAndTwi, scopeIds)

export const settings: JsonObject = {
  ...withIds(sampleParamsAndSafety, settingIds),
  ...ofP5,
}

export const release = withIds(sampleSopRelease, { corrections: "REV" })

export const existingSettings = withIds(existingParamsAndSafety, settingIds)

type Changed = {
  scope?: JsonObject
  settings?: JsonObject
  release?: JsonObject
}

export const newLine = (changed: Changed = {}): GateWork => ({
  limits: startingLimits,
  records: {
    [SCOPE_AND_TWI]: changed.scope ?? scope,
    [PARAMS_AND_SAFETY]: changed.settings ?? settings,
    [SOP_RELEASE]: changed.release ?? release,
  },
})

export const existingLine = (changed: Changed = {}): GateWork =>
  newLine({
    scope: withIds(existingScopeAndTwi, scopeIds),
    settings: existingSettings,
    ...changed,
  })
