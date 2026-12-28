import type { Column } from "@imhogen/engine/tools/define-tool"

import {
  keptId,
  list,
  longText,
  NO,
  register,
  resultOf,
  text,
  YES,
} from "../settled-tables"

// The tables of P6.1 Space & Hygiene SLP as data, which the screen, its rules and the
// checks read (lib/space-slp.ts).

export const LEAST_ZONES = 6

export const LEAST_PAIRS = 7

export const NOTHING = "-"

export const RAW = "Zone 1: Raw / Dirty"

export const HIGH_CARE = "Zone 4: High-Care Clean"

export const hygieneClasses = [
  RAW,
  "Zone 2: Wet Processing",
  "Zone 3: Dry Thermal",
  HIGH_CARE,
  "Zone 5: Utility / Isolated",
]

export const PASS = "Pass"

export const TOO_NARROW = "Too narrow"

export const CLEAN = "Clean"

export const CROSS_TRAFFIC = "Cross-traffic"

// The letters of Muther's systematic layout planning.
export const RATINGS = {
  A: "Absolutely necessary",
  E: "Especially important",
  I: "Important",
  O: "Ordinary",
  U: "Unimportant",
  X: "Undesirable",
}

export const KEEP_APART = "X"

export const positiveNumber = (key: string, label: string): Column => ({
  key,
  label,
  type: "number",
  positive: true,
  required: true,
})

// A number or a few words the app works out, as narrow as a number.
export const shortResult = (key: string, label: string): Column => ({
  key,
  label,
  type: "text",
  systemFilled: true,
  wraps: true,
  isShort: true,
})

export const zones = register({
  key: "zones",
  label: "Zone space allocation, hygiene classification & clearance check",
  least: LEAST_ZONES,
  plural: "zones",
  settledWhen: {},
  count: { key: "clearancePassed", label: "Clearance passed" },
  columns: [
    keptId("Zone ID", "ZN-", "lastZone"),
    text("name", "Process Zone / Area"),
    list("hygieneClass", "Hygiene Class", hygieneClasses),
    positiveNumber("equipArea", "Equip Area (m²)"),
    {
      key: "accessArea",
      label: "Access / Aisle (m²)",
      type: "number",
      required: true,
    },
    shortResult("totalArea", "Total Area (m²)"),
    positiveNumber("clearance", "Maint Clear (m)"),
    {
      ...resultOf("clearanceResult", "Clearance", {
        [NOTHING]: null,
        [PASS]: "good",
        [TOO_NARROW]: "bad",
      }),
      warnsOn: [TOO_NARROW],
    },
  ],
})

export const ZONES = zones.field.key

export const zonePick = (key: string, label: string) => ({
  key,
  label,
  type: "select" as const,
  options: [],
  optionsFrom: [{ field: ZONES, column: "id", describedBy: "name" }],
  storesId: true as const,
})

export const pairs = register({
  key: "pairs",
  label: "Muther SLP closeness matrix",
  least: LEAST_PAIRS,
  plural: "pairs",
  settledWhen: {},
  count: { key: "pairsWithTraffic", label: "Pairs with cross-traffic" },
  columns: [
    keptId("Pair ID", "SLP-", "lastPair"),
    { ...zonePick("fromZone", "From Zone"), required: true },
    { ...zonePick("toZone", "To Zone"), required: true },
    {
      key: "rating",
      label: "SLP Rating",
      type: "select",
      options: Object.keys(RATINGS),
      optionNames: RATINGS,
      required: true,
    },
    longText("rationale", "Closeness Rationale"),
    text("barrier", "Hygiene Barrier?"),
    list("crossTraffic", "Cross-Traffic?", [NO, YES]),
    {
      ...resultOf("hygiene", "Hygiene", {
        [NOTHING]: null,
        [CLEAN]: "good",
        [CROSS_TRAFFIC]: "bad",
      }),
      warnsOn: [CROSS_TRAFFIC],
    },
  ],
})

export const PAIRS = pairs.field.key
