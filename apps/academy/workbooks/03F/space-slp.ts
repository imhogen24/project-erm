import { defineTool } from "@imhogen/engine/tools/define-tool"

import { SPACE_SLP } from "@/lib/tool-id"

import { lastNumber, totalInWords } from "../totals"
import { finishedMachinesTable } from "./machine-tables"
import { pairs, zones } from "./space-tables"

const ofZones = (key: string, label: string) => ({
  ...totalInWords(key, label),
  section: "Zone totals",
})

const ofPairs = (key: string, label: string) => ({
  ...totalInWords(key, label),
  section: "Pair totals",
})

// P6.1: the areas of the building, the room each needs, and which must be close together
// or kept apart, then where the finished custom machines stand. The rules are in
// lib/space-slp.ts and lib/placed-machines.ts.
export const spaceSlp = defineTool({
  id: SPACE_SLP,
  name: "Space & Hygiene SLP",
  workbook: "03F",
  tier: "both",
  fields: [
    zones.field,
    lastNumber("lastZone"),
    ofZones("equipmentArea", "Equipment area"),
    ofZones("accessTotal", "Access and aisles"),
    ofZones("footprint", "Total footprint"),
    ofZones("narrowest", "Narrowest clearance"),
    ofZones(zones.count.key, zones.count.label),
    pairs.field,
    lastNumber("lastPair"),
    ofPairs("pairsApart", "Pairs to keep apart, rated X"),
    ofPairs(pairs.count.key, pairs.count.label),
    finishedMachinesTable,
  ],
})
