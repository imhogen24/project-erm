import type { JsonObject } from "@/db/schema"
import { DES_SIMULATION, LAYOUT_TRADE_OFF, SPACE_SLP } from "@/lib/tool-id"
import { CALIBRATIONS } from "@/workbooks/03F/des-tables"

import type { SeedPerson, SeedScreens } from "./seed-data"

// The sheet's sample of 03F, its rows word for word. The app
// gives their IDs: ZN-01, SLP-01, MOV-01, CRT-01 and SCN-01 on.

export const sampleSpaceSlp: JsonObject = {
  zones: [
    {
      name: "Raw Cassava Reception & Dry Sort",
      hygieneClass: "Zone 1: Raw / Dirty",
      equipArea: 24,
      accessArea: 12,
      clearance: 1.5,
    },
    {
      name: "Drum Washing & Abrasive Peeling",
      hygieneClass: "Zone 2: Wet Processing",
      equipArea: 32,
      accessArea: 16,
      clearance: 1.5,
    },
    {
      name: "Hammer Grating & Hydraulic Press",
      hygieneClass: "Zone 2: Wet Processing",
      equipArea: 28,
      accessArea: 14,
      clearance: 1.4,
    },
    {
      name: "Flash Drying, Milling & Cyclone",
      hygieneClass: "Zone 3: Dry Thermal",
      equipArea: 45,
      accessArea: 20,
      clearance: 1.8,
    },
    {
      name: "Sifting, Bagging & Finished Store",
      hygieneClass: "Zone 4: High-Care Clean",
      equipArea: 30,
      accessArea: 15,
      clearance: 1.5,
    },
    {
      name: "Utility Bay (Boiler, Genset, MCC)",
      hygieneClass: "Zone 5: Utility / Isolated",
      equipArea: 22,
      accessArea: 10,
      clearance: 1.5,
    },
  ],
  pairs: [
    {
      fromZone: "ZN-01",
      toZone: "ZN-02",
      rating: "A",
      rationale: "Direct gravity/conveyor feed; minimizes mud spread",
      barrier: "Partition Wall",
      crossTraffic: "No",
    },
    {
      fromZone: "ZN-02",
      toZone: "ZN-03",
      rating: "A",
      rationale: "Wet tuber transfer; shared floor drain trench",
      barrier: "None (Wet)",
      crossTraffic: "No",
    },
    {
      fromZone: "ZN-03",
      toZone: "ZN-04",
      rating: "A",
      rationale: "Wet cake screw-conveyed directly to disintegrator",
      barrier: "Airlock Flap",
      crossTraffic: "No",
    },
    {
      fromZone: "ZN-04",
      toZone: "ZN-05",
      rating: "E",
      rationale: "Pneumatic cyclone discharge to enclosed sifter",
      barrier: "Positive Pressure",
      crossTraffic: "No",
    },
    {
      fromZone: "ZN-01",
      toZone: "ZN-05",
      rating: "X",
      rationale: "Raw soil/microbial contamination vs. finished flour",
      barrier: "Full Wall + Separate Door",
      crossTraffic: "No",
    },
    {
      fromZone: "ZN-06",
      toZone: "ZN-05",
      rating: "X",
      rationale: "Boiler/genset exhaust & maintenance traffic isolated",
      barrier: "External Utility Pad",
      crossTraffic: "No",
    },
    {
      fromZone: "ZN-06",
      toZone: "ZN-04",
      rating: "E",
      rationale: "Shortens hot-air/steam duct run & heat loss",
      barrier: "Fire-Rated Wall",
      crossTraffic: "No",
    },
  ],
}

const moveOf = (
  material: string,
  fromZone: string,
  toZone: string | null,
  mass: number,
  [distanceA, distanceB, distanceC]: [number, number, number]
) => ({
  material,
  fromZone,
  ...(toZone === null ? { goesTo: "Outside" } : { goesTo: "Another zone", toZone }),
  mass,
  distanceA,
  distanceB,
  distanceC,
})

const criterionOf = (
  criterion: string,
  weight: number,
  [scoreA, scoreB, scoreC]: [number, number, number],
  rationale: string
) => ({ criterion, weight, scoreA, scoreB, scoreC, rationale })

// Everything but the drawing.
export const sampleLayoutTradeOff: JsonObject = {
  layouts: [
    {
      layout: "Layout A",
      name: "Linear",
      description:
        "Machines in one straight line, raw roots in at one end and bags out at the other",
    },
    {
      layout: "Layout B",
      name: "U-Cell Zoned",
      description: "Machines in a U, raw and clean ends apart",
    },
    {
      layout: "Layout C",
      name: "Compact L-Flow",
      description:
        "Machines around one corner, the dryer on the short side next to the utility bay",
    },
  ],
  moves: [
    moveOf("Raw cassava", "ZN-01", "ZN-02", 1150, [8, 4.5, 6]),
    moveOf("Washed and peeled roots", "ZN-02", "ZN-03", 920, [7.5, 4, 5]),
    moveOf("Wet cake", "ZN-03", "ZN-04", 520, [9, 5, 5.5]),
    moveOf("Dried flour", "ZN-04", "ZN-05", 290, [8.5, 4.5, 6.5]),
    moveOf("Peel waste", "ZN-02", null, 230, [12, 5, 8]),
  ],
  criteria: [
    criterionOf(
      "Hygiene Segregation & Zero Cross-Traffic",
      30,
      [3, 4.9, 4],
      "Layout B isolates Zone 1 raw from Zone 4 bagging"
    ),
    // The sheet says 48%. The flow moments give 47%.
    criterionOf(
      "Material Handling Flow Moment (kg*m/hr)",
      25,
      [2.8, 4.8, 4.1],
      "Layout B reduces flow moment by 47% vs. Linear"
    ),
    criterionOf(
      "Maintenance Clearance & Hoist Access",
      20,
      [3.5, 4.6, 3.8],
      ">=1.4 m perimeter aisle around Press & Dryer"
    ),
    criterionOf(
      "Utility Header & Ductwork Economy",
      15,
      [3.2, 4.5, 4.2],
      "Utility bay backs directly onto Flash Dryer"
    ),
    criterionOf(
      "Future Line Expansion Flexibility",
      10,
      [4, 4.2, 3.5],
      "Open outer bay allows 2nd parallel press"
    ),
  ],
}

// Each beside the fixed cells of its row.
const rowsOfCalibration = (typed: JsonObject[]) =>
  CALIBRATIONS.map((row, index) => ({ ...row, ...typed[index] }))

export const sampleSimulation: JsonObject = {
  calibration: rowsOfCalibration([
    {
      baseline: 860,
      source: "3-day timed run after the quick fixes",
      simulated: 848,
    },
    { baseline: 48, source: "Time study, WS-05 press", simulated: 48.8 },
    {
      baseline: 4.2,
      source: "Count at the press, every hour for 3 days",
      simulated: 4.1,
    },
    { baseline: 271.5, source: "Value stream map", simulated: 265 },
  ]),
  scenarios: [
    {
      configuration: "Baseline: Current Layout + Single Press",
      throughput: 848,
      utilization: 96,
      leadTime: 265,
      recommendation: "Baseline Ref",
    },
    {
      configuration: "Layout B (U-Cell) + 2nd Hydraulic Press",
      throughput: 1085,
      utilization: 78,
      leadTime: 168,
      recommendation: "Meets Nominal",
    },
    {
      configuration: "Optimal: Layout B + 2x Press + Surge Hopper",
      throughput: 1210,
      utilization: 82,
      leadTime: 145,
      recommendation: "Recommended (+15% Peak)",
    },
    {
      configuration: "Stress Test: +15% Peak + 10% Downtime",
      throughput: 1040,
      utilization: 89,
      leadTime: 178,
      recommendation: "Resilient >1,000 kg/hr",
    },
  ],
}

// What the supervisor must set before the phase can pass.
export const sampleTargetThroughput = {
  limit: "target_throughput" as const,
  value: "1000",
  reason: "Agreed with the plant as the least the new layout must give",
}

// Every screen of the phase, complete, in the order of the menu, for the seed, the tests
// of the server and the browser tests (fillScreens). It passes every check once
// the target throughput is set (sampleTargetThroughput).
export const factoryLayoutRecords = (
  by: SeedPerson
): SeedScreens["records"] => [
  { by, toolId: SPACE_SLP, values: sampleSpaceSlp },
  {
    by,
    toolId: LAYOUT_TRADE_OFF,
    values: sampleLayoutTradeOff,
    drawings: [{ field: "layoutDrawing", picture: "flour-line-layout" }],
  },
  { by, toolId: DES_SIMULATION, values: sampleSimulation },
]
