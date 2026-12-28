import type { JsonObject } from "@/db/schema"
import { PARAMS_AND_SAFETY, SCOPE_AND_TWI, SOP_RELEASE } from "@/lib/tool-id"
import { FROM_P5, OWN_LIMITS } from "@/workbooks/03G/settings-tables"

import type { SeedPerson, SeedScreens } from "./seed-data"

// The sheet's sample of 03G. The app gives the IDs: SOP-01, TWI-01, PRM-01, SAF-01 and
// REV-01 on. Machines, tags and limits are those of the sample's P4 and P5
// (seed-equipment.ts, seed-controls.ts), where the sheet names others.

const sopRows = [
  {
    name: "Reception, Weighing & Drum Wash",
    role: "Intake & Wash Operator",
    boundary: "Raw root offloading -> Clean washed roots at peeler feed",
    skill: "Basic Hygiene + PPE",
    rev: "Rev A",
  },
  {
    name: "Abrasive Peeling & Trim Inspection",
    role: "Peeling Line Operators (2)",
    boundary: "Washed roots -> Trimmed clean roots (<2% peel residue)",
    skill: "Blade Safety + GMP",
    rev: "Rev A",
  },
  {
    name: "Hammer Grating & Dewatering Press",
    role: "Grater & Press Operator",
    boundary: "Peeled roots -> Dewatered cake (42–45% MC)",
    skill: "Hydraulic Press Cert",
    rev: "Rev A",
  },
  {
    name: "Flash Drying, Milling & Bagging",
    role: "Dryer & Milling Operator",
    boundary: "Dewatered cake -> Packaged HQCF (<=12.0% MC)",
    skill: "Thermal Burner + PLC",
    rev: "Rev A",
  },
  {
    name: "End-of-Shift CIP Washdown & LOTO",
    role: "Sanitation & Maint Tech",
    boundary: "Line shutdown -> Sanitized food zones & LOTO verified",
    skill: "LOTO Authorized",
    rev: "Rev A",
  },
]

const withMachines = (...machines: string[]) =>
  sopRows.map((row, index) => ({
    ...row,
    ...(machines[index] && { machines: machines[index] }),
  }))

const steps = [
  {
    sop: "SOP-01",
    step: "Inspect & Pre-Flush Drum Washer",
    equipment: "EQ-01 / P-101",
    keyPoint: "Verify inline Y-strainer clean & 2.5 bar spray",
    reason: "Prevents nozzle clogging & grit carryover",
    prevented: "Abrasive wear & soil >3%",
    minutes: 3.5,
    visual: "Yes",
  },
  {
    sop: "SOP-01",
    step: "Meter Sorted Roots into Washer",
    equipment: "Platform Scale",
    keyPoint: "Load 1,000–1,150 kg/hr steady feed (no surge)",
    reason: "Maintains 4 min residence time for grit removal",
    prevented: "Washing overload & mud carryover",
    minutes: 4,
    visual: "Yes",
  },
  {
    sop: "SOP-02",
    step: "Run Abrasive Peeler & Trim Check",
    equipment: "EQ-02 / Trim Table",
    keyPoint: "Set 90 s batch drum cycle; trim dark eyes",
    reason: "Avoids over-peeling flesh loss (>18%) & peel bits",
    prevented: "Bitter taste & high ash content",
    minutes: 5.5,
    visual: "Yes",
  },
  {
    sop: "SOP-03",
    step: "Feed Hammer Grater at Controlled Rate",
    equipment: "EQ-03 (15 kW)",
    keyPoint: "Confirm ammeter < 28 A; zero metal foreign objects",
    reason: "Prevents rotor jam & screen perforation",
    prevented: "Screen tear & motor trip",
    minutes: 4.5,
    visual: "Yes",
  },
  {
    sop: "SOP-03",
    step: "Bag Mash & Run Hydraulic Press",
    equipment: "EQ-05 Press",
    keyPoint: "Hold 180 bar until cake reaches 42–45% MC",
    reason: "Reduces thermal load on downstream flash dryer",
    prevented: "Dryer overload & wet clumping",
    minutes: 8,
    visual: "Yes",
  },
  {
    sop: "SOP-04",
    step: "Pre-Heat Flash Dryer & Lock Loop",
    equipment: "EQ-07 / EQ-08",
    keyPoint: "Stabilize inlet TT-701 at 140 °C before feed",
    reason: "Ensures instant flash evaporation without scorching",
    prevented: "Under-dried flour (>12% MC)",
    minutes: 6,
    visual: "Yes",
  },
  {
    sop: "SOP-04",
    step: "Monitor Cyclone & Hammer Mill Fineness",
    equipment: "EQ-09 / Sieve",
    keyPoint: "Check cyclone PDT-702 (at most 1.8 kPa) & 100-mesh",
    reason: "Detects filter blinding or screen wear early",
    prevented: "Product loss & coarse grit",
    minutes: 3.5,
    visual: "Yes",
  },
  {
    sop: "SOP-04",
    step: "Weigh, Moisture-Test & Seal HQCF Bags",
    equipment: "Bagging Scale / Analyzer",
    keyPoint: "Verify <=12.0% MC & 25.0 kg net before stitching",
    reason: "Guarantees 12-month shelf stability",
    prevented: "Mold spoilage & short weight",
    minutes: 4,
    visual: "Yes",
  },
  {
    sop: "SOP-05",
    step: "Execute Zero-Energy LOTO Isolation",
    equipment: "MCC-01 / V-01..04",
    keyPoint: "Lock main breaker & test zero voltage (< 1 V) before open",
    reason: "Eliminates unexpected startup during washdown",
    prevented: "Amputation / entanglement",
    minutes: 3,
    visual: "Yes",
  },
  {
    sop: "SOP-05",
    step: "Complete Food-Zone CIP Washdown & Swab",
    equipment: "CIP Hose / Swab",
    keyPoint: "Rinse, food-grade sanitize & dry-wipe SS304",
    reason: "Prevents microbial biofilm & starch crusting",
    prevented: "Microbial contamination",
    minutes: 3,
    visual: "Yes",
  },
]

export const sampleScopeAndTwi: JsonObject = {
  sops: withMachines(
    "EQ-01",
    "EQ-02",
    "EQ-03, EQ-04, EQ-05",
    "EQ-06, EQ-07, EQ-08, EQ-09, EQ-10"
  ),
  steps,
}

// The same on an existing line, whose stations are WS-01 to WS-05 on P2.1.
export const existingScopeAndTwi: JsonObject = {
  sops: withMachines("WS-01", "WS-02", "WS-03", "WS-04, WS-05"),
  steps,
}

const ofP5 = (
  variable: string,
  sop: string,
  instruments: string,
  frequency: string
) => ({ sop, from: FROM_P5, variable, instruments, frequency })

const peelerCycle = {
  sop: "SOP-02",
  from: OWN_LIMITS,
  name: "Peeler Batch Drum Cycle Time",
  unit: "s",
  target: 90,
  lowest: 85,
  highest: 95,
  gauge: "PLC Timer T-02",
  frequency: "Every batch",
}

const cakeMoisture = {
  sop: "SOP-03",
  from: OWN_LIMITS,
  name: "Dewatered Cake Target Moisture",
  unit: "% WB",
  target: 43.5,
  lowest: 42,
  highest: 45,
  gauge: "Halogen Analyzer",
  frequency: "Hourly",
}

const flourMoisture = {
  sop: "SOP-04",
  from: OWN_LIMITS,
  name: "Final Packaged HQCF Moisture",
  unit: "% WB",
  target: 11.5,
  highest: 12,
  gauge: "Moisture Analyzer",
  frequency: "Every 4 bags",
}

const safety = [
  {
    sop: "SOP-01",
    hazard: "Slip / Wet Floor & Spray",
    ppe: "Non-slip boots, apron, goggles",
    isolation: "V-101 Main Water Valve",
    preStart: "Verify floor drain grates clear",
    hazards: "HAZ-01",
    verified: "Yes",
  },
  {
    sop: "SOP-02",
    hazard: "Rotating Abrasive Drum / Knife",
    ppe: "Cut-resistant gloves, face shield",
    isolation: "MCC-02 Peeler Breaker",
    preStart: "Interlock lid switch tested",
    hazards: "HAZ-02",
    verified: "Yes",
  },
  {
    sop: "SOP-03",
    hazard: "High-Speed Rotor & Pinch",
    ppe: "Ear muffs, safety glasses, steel-toe",
    isolation: "MCC-04 Grater Breaker",
    preStart: "Feed hopper grate bolted shut",
    hazards: "HAZ-03",
    verified: "Yes",
  },
  {
    sop: "SOP-03",
    hazard: "180 bar Hydraulic Pinch / Burst",
    ppe: "Face shield, safety boots, gloves",
    isolation: "MCC-05 + Bleed Valve V-302",
    preStart: "Inspect hoses & relief PSV-301",
    hazards: "HAZ-04",
    verified: "Yes",
  },
  {
    sop: "SOP-04",
    hazard: "Hot Surface (140 °C) & Dust",
    ppe: "Heat gloves, N95 dust mask, goggles",
    isolation: "Burner Gas Valve + MCC-06",
    preStart: "Verify TT-701 & E-Stop HS-001",
    hazards: "HAZ-05",
    verified: "Yes",
  },
  {
    sop: "SOP-05",
    hazard: "Electrical Shock & Chemical CIP",
    ppe: "Nitrile gloves, goggles, apron",
    isolation: "Main Isolator MCC-00 (Padlock)",
    preStart: "Zero-energy voltage test < 1 V",
    hazards: "HAZ-08",
    verified: "Yes",
  },
]

export const sampleParamsAndSafety: JsonObject = {
  parameters: [
    ofP5("CTL-01", "SOP-01", "PT-101", "Every 2 hrs"),
    ofP5("CTL-02", "SOP-02", "IT-201", "Every batch"),
    ofP5("CTL-03", "SOP-03", "TT-401", "Every 2 hrs"),
    ofP5("CTL-04", "SOP-03", "PT-501", "Every press cycle"),
    ofP5("CTL-05", "SOP-04", "TT-701", "Continuous / SCADA"),
    ofP5("CTL-06", "SOP-04", "TT-702", "Continuous / SCADA"),
    ofP5("CTL-07", "SOP-04", "PDT-702", "Every 2 hrs"),
    ofP5("CTL-08", "SOP-04", "PDT-702", "Every 2 hrs"),
    peelerCycle,
    cakeMoisture,
    flourMoisture,
  ],
  safety,
}

// The sheet's own eight parameters, for a line that has no P5.
export const existingParamsAndSafety: JsonObject = {
  parameters: [
    {
      sop: "SOP-01",
      from: OWN_LIMITS,
      name: "Washer Spray Header Pressure",
      unit: "bar",
      target: 2.5,
      lowest: 2.2,
      highest: 2.8,
      gauge: "PI-101 Gauge",
      frequency: "Every 2 hrs",
    },
    peelerCycle,
    {
      sop: "SOP-03",
      from: OWN_LIMITS,
      name: "Hydraulic Press Operating Pressure",
      unit: "bar",
      target: 200,
      lowest: 190,
      highest: 210,
      gauge: "PI-301 Gauge",
      frequency: "Every press cycle",
    },
    cakeMoisture,
    {
      sop: "SOP-04",
      from: OWN_LIMITS,
      name: "Flash Dryer Inlet Air Temp",
      unit: "°C",
      target: 140,
      lowest: 137,
      highest: 143,
      gauge: "TI-101 / TIC-101",
      frequency: "Continuous / SCADA",
    },
    {
      sop: "SOP-04",
      from: OWN_LIMITS,
      name: "Flash Dryer Exhaust Temp",
      unit: "°C",
      target: 72,
      lowest: 68,
      highest: 76,
      gauge: "TI-102",
      frequency: "Continuous / SCADA",
    },
    {
      sop: "SOP-04",
      from: OWN_LIMITS,
      name: "Cyclone Differential Pressure",
      unit: "kPa",
      target: 1.1,
      lowest: 0.8,
      highest: 1.5,
      gauge: "PDT-101",
      frequency: "Every 2 hrs",
    },
    flourMoisture,
  ],
  safety: safety.map((row) => ({ ...row, hazards: "" })),
}

export const sampleSopRelease: JsonObject = {
  corrections: [
    {
      date: "2026-12-14",
      sop: "SOP-02",
      reviewer: "Peeling Lead + DE",
      feedback: "Step TWI-03 lacked exact 90 s timer tolerance.",
      action: "Added the 85 to 95 s limit in P7.2",
      owner: "DE",
      status: "Closed",
    },
    {
      date: "2026-12-15",
      sop: "SOP-03",
      reviewer: "Press Operator + TE",
      feedback: "Bleed valve V-302 tag missing from LOTO step.",
      action: "Added V-302 depressurization step to SAF-04.",
      owner: "TE",
      status: "Closed",
    },
    {
      date: "2026-12-15",
      sop: "SOP-04",
      reviewer: "Dryer Operator + SUP",
      feedback: "Clarify 140 °C pre-heat wait before feeding cake.",
      action: "Updated TWI-06 & linked TT-701 alarm setpoint.",
      owner: "DE",
      status: "Closed",
    },
    {
      date: "2026-12-16",
      sop: "SOP-05",
      reviewer: "Sanitation Tech + PL",
      feedback: "Add zero-energy multimeter check (<1 V) to TWI-09.",
      action: "Added <1 V verification to TWI-09 & SAF-06.",
      owner: "TE",
      status: "Closed",
    },
  ],
  release: [
    {
      id: "SOP-01",
      title: "Cassava Reception, Weighing & Drum Washing SOP",
      location: "Reception Bay Laminated Board",
      owner: "DE",
      issued: "Yes",
    },
    {
      id: "SOP-02",
      title: "Abrasive Peeling & Manual Trim Inspection SOP",
      location: "Peeling Station Pillar A2",
      owner: "DE",
      issued: "Yes",
    },
    {
      id: "SOP-03",
      title: "Hammer-Mill Grating & 180-bar Dewatering SOP",
      location: "Press Frame Operator Console",
      owner: "TE",
      issued: "Yes",
    },
    {
      id: "SOP-04",
      title: "Flash Drying, Cyclone Milling & HQCF Bagging SOP",
      location: "Dryer & Bagging Control Panel",
      owner: "DE",
      issued: "Yes",
    },
    {
      id: "SOP-05",
      title: "End-of-Shift CIP Washdown & Zero-Energy LOTO SOP",
      location: "Main MCC-00 & CIP Cabinet",
      owner: "TE",
      issued: "Yes",
    },
  ],
}

// Every screen of the phase, complete, in the order of the menu, for the seed, the tests
// of the server and the browser tests (fillScreens). A new line needs the answers of
// controlPhaseRecords in its P5.
export const standardWorkRecords = (
  by: SeedPerson,
  line: "new" | "existing" = "new"
): SeedScreens["records"] => [
  {
    by,
    toolId: SCOPE_AND_TWI,
    values: line === "new" ? sampleScopeAndTwi : existingScopeAndTwi,
  },
  {
    by,
    toolId: PARAMS_AND_SAFETY,
    values: line === "new" ? sampleParamsAndSafety : existingParamsAndSafety,
    drawings: [{ field: "visualGuides", picture: "breaker-lock-out" }],
  },
  { by, toolId: SOP_RELEASE, values: sampleSopRelease },
]
