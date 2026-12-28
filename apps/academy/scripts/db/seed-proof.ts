import type { ActionContext } from "@imhogen/engine/context"
import type { ToolRecord } from "@imhogen/engine/records/record"

import type { JsonObject } from "@/db/schema"
import { AT_MOST, BETWEEN } from "@/lib/spec-lists"
import { routes } from "@/lib/project-routes"
import {
  DOE_PLAN,
  INSTRUMENT_LOG,
  PRE_TRIAL,
  PROOF_AND_BOUNDARY,
  RIG_AND_BOM,
  SUBSYSTEMS_AND_TRL,
} from "@/lib/tool-id"
import { samplePartsDrawing } from "@/samples/parts"
import { NAMED_DOMAINS, PASS } from "@/workbooks/04G/pre-trial-tables"
import { LOCKED } from "@/workbooks/04G/proof-tables"
import { NO, YES } from "@/workbooks/settled-tables"

import { keepPicked, sampleDoePlan } from "./seed-experiments"
import { sampleSubsystems } from "./seed-feasibility"
import { sampleInstruments } from "./seed-investigation"

// Complete answers for the screens of 04G, with the texts and the numbers of the sheet,
// for the seed and the tests. A stage that builds another screen of the phase adds its
// answers to `proofAnswers`.

const PRODUCT = routes["AC-PD"].name

const BETTER_PROCESS = routes["AC-PR-A"].name

const NEW_LINE = routes["AC-PR-B"].name

const boundaryRows = [
  [
    "Solar-Biomass Hybrid Heat Coupling",
    "Prove transient biomass gasifier ramp compensates 60% solar drop",
    "Commercial automated PLC/SCADA louver actuator",
    "Benchtop Rig",
    [PRODUCT, NEW_LINE],
  ],
  [
    "Flash-Drying Pneumatic Tube (Benchtop)",
    "Prove 42%->12% WB single-pass drying at 35 kg/hr lab scale",
    "Full 1,000 kg/hr plant structural frame & cyclone tower",
    "Benchtop Rig",
    [BETTER_PROCESS, NEW_LINE],
  ],
  [
    "Gasifier Tar-Cracking & Heat Exchanger",
    "Prove <=50 mg/Nm3 tar & zero smoke taint on HQCF flour",
    "ASME pressure vessel stamping & production weldments",
    "Breadboard",
    [PRODUCT],
  ],
  [
    "Wet-Mash Feeder & Dispersion",
    "Prove lump-free dispersion into 140 °C vertical flash column",
    "Sanitary food-grade SS316L electropolished hopper",
    "Lab Feeder",
    [PRODUCT],
  ],
  [
    "Instrumentation & Data Acquisition",
    "Log multi-point Type-K temps, airflow & exit moisture",
    "Industrial IP65 MCC panel & HMI operator station",
    "Lab DAQ",
    [NEW_LINE],
  ],
] as const

const criterionRows: JsonObject[] = [
  {
    criterion: "Drying Air Stability Under Cloud Transient",
    refs: "GAP-F03",
    protocol: "Step solar collector -60% for 5 min; biomass ramp",
    aim: 140,
    comparison: BETWEEN,
    target: 135,
    upTo: 145,
    unit: "°C",
  },
  {
    criterion: "Final HQCF Flour Moisture Content",
    refs: "EXP-01",
    protocol: "42.0% WB mash @ 35 kg/hr benchtop feed, 16 m/s",
    aim: 12,
    comparison: AT_MOST,
    target: 12.5,
    unit: "% WB",
  },
  {
    criterion: "Thermal Specific Energy Consumption (SEC)",
    refs: "EXP-03",
    protocol: "Steady hybrid operation across 30-min window",
    aim: 3.9,
    comparison: AT_MOST,
    target: 4.2,
    unit: "MJ/kg H2O",
  },
  {
    criterion: "Gasifier Tar & Flour Taint Check",
    refs: "GAP-F01",
    protocol: "Hot-end cyclone + secondary air; sensory/gravimetric",
    aim: 50,
    comparison: AT_MOST,
    target: 50,
    unit: "mg/Nm3",
  },
  {
    criterion: "Continuous Feeder-to-Column Flow Stability",
    refs: "GAP-F02",
    protocol: "30-min continuous run with zero bridging/choking",
    aim: 35,
    comparison: BETWEEN,
    target: 33,
    upTo: 37,
    unit: "kg/hr",
  },
]

export const sampleProof: JsonObject = {
  boundaries: boundaryRows.map(
    ([element, proves, excludes, fidelity, route]) => ({
      element,
      proves,
      excludes,
      fidelity,
      route: route.join(", "),
      creep: NO,
      status: LOCKED,
    })
  ),
  criteria: criterionRows.map((row) => ({
    ...row,
    kind: "Performance",
    locked: YES,
  })),
}

const subsystemRows = [
  [
    "Solar Collector Simulator / Heater",
    "Deliver variable 0–8 kW thermal air preheat",
    "DEM-01",
    3,
    "Lab Heater Bank",
  ],
  [
    "Benchtop Biomass Gasifier + Cyclone",
    "Provide 10–15 kWth tar-cracked hot gas",
    "DEM-01, DEM-04",
    2,
    "Modular Lab Unit",
  ],
  [
    "Shell-and-Tube Heat Exchanger",
    "Isolate clean drying air from flue gas",
    "DEM-03, DEM-04",
    3,
    "COTS SS304 HX",
  ],
  [
    "Benchtop Flash Column (Ø100 mm x 4 m)",
    "Pneumatic drying of 42%->12% WB mash",
    "DEM-02, DEM-03",
    3,
    "Galv/Alu Duct Rig",
  ],
  [
    "Screw Disintegrator Feeder + DAQ",
    "Meter 35 kg/hr mash & log T/RH/Flow",
    "DEM-05",
    3,
    "Lab Auger + NI DAQ",
  ],
] as const

const ALL_SUBSYSTEMS = "ARC-01, ARC-02, ARC-03, ARC-04, ARC-05"

const partRows = [
  [
    "8 kW Variable Electric Air Heater (Solar Sim)",
    "ARC-01",
    "Lab / COTS",
    1850,
  ],
  [
    "Benchtop Downdraft Gasifier Drum & Refractory",
    "ARC-02",
    "Workshop Fab",
    2400,
  ],
  [
    "High-Efficiency Gas Cyclone & Secondary Burner",
    "ARC-02",
    "Workshop Fab",
    1450,
  ],
  [
    "SS304 Brazed Plate / Shell-Tube Heat Exchanger",
    "ARC-03",
    "COTS Buy",
    2200,
  ],
  [
    "4 m Galvanized Pneumatic Flash Duct + Mini Cyclone",
    "ARC-04",
    "Workshop Fab",
    1350,
  ],
  ["1.1 kW Centrifugal Blower + Manual Damper", "ARC-04", "COTS Buy", 1150],
  [
    "Benchtop Auger Disintegrator & Variable Speed Drive",
    "ARC-05",
    "Lab / COTS",
    950,
  ],
  [
    "High-Temp Gasket Kit, Mineral Wool & Fittings",
    ALL_SUBSYSTEMS,
    "COTS Buy",
    450,
  ],
] as const

// P7.2 without its schematic.
export const sampleRig: JsonObject = {
  architecture: subsystemRows.map(
    ([name, does, shows, entryTrl, approach]) => ({
      name,
      function: does,
      criteria: shows,
      entryTrl,
      targetTrl: 4,
      approach,
      ready: YES,
    })
  ),
  parts: partRows.map(([description, subsystem, source, unitCost]) => ({
    description,
    subsystem,
    source,
    quantity: 1,
    unitCost,
    procured: YES,
  })),
}

// In the order of the named domains. The sheet's staff codes are the roles of the team.
const inspectionRows = [
  [
    "Flash column verticality ±1°, zero air leaks at flanged joints",
    "Soap-bubble & plumb check",
    "",
    "TE",
    "2026-12-10",
  ],
  [
    "Surface temp <=55 °C on operator-accessible HX & gasifier shells",
    "IR thermometer @ 150°C dry run",
    "",
    "TE",
    "2026-12-10",
  ],
  [
    "Zero CO/flue gas leakage into clean drying-air side of HX",
    "Portable CO meter (<5 ppm)",
    "",
    "DE",
    "2026-12-11",
  ],
  [
    "All 5 Type-K TCs, anemometer & moisture balance calibrated (04B)",
    "Cert check vs. 04B Cal Log",
    "INS-01, INS-02, INS-03",
    "TE",
    "2026-12-11",
  ],
  [
    "8 kW heater & 1.1 kW blower E-stop trips <1.0 s; earth <0.5 Ohm",
    "Multimeter + trip test",
    "",
    "TE",
    "2026-12-11",
  ],
  [
    "ABC/CO2 extinguisher within 3 m; thermal gloves & goggles staged",
    "Lab safety walkthrough",
    "",
    "PL",
    "2026-12-11",
  ],
] as const

// P7.3 with every inspection cleared, without its photos.
export const sampleInspection: JsonObject = {
  inspections: inspectionRows.map(
    ([requirement, evidence, instruments, inspector, inspectedOn], index) => ({
      domain: NAMED_DOMAINS[index]!,
      requirement,
      evidence,
      instruments,
      inspector,
      inspectedOn,
      result: PASS,
    })
  ),
}

// What the team fills in on each screen of the phase.
export const proofAnswers: readonly { toolId: string; values: JsonObject }[] = [
  { toolId: PROOF_AND_BOUNDARY, values: sampleProof },
  {
    toolId: RIG_AND_BOM,
    values: { ...sampleRig, schematic: samplePartsDrawing },
  },
  {
    toolId: PRE_TRIAL,
    values: { ...sampleInspection, rigPhotos: samplePartsDrawing },
  },
]

// Fills in the open phase of a project. Of a project whose earlier phases were approved
// with no records, it keeps the rows that the screens pick.
export async function fillProof({
  database,
  projectId,
  save,
}: {
  database: ActionContext["database"]
  projectId: string
  // Saves one screen as the team.
  save: (toolId: string, values: JsonObject) => Promise<ToolRecord>
}): Promise<void> {
  await keepPicked(database, projectId, [
    { toolId: INSTRUMENT_LOG, values: sampleInstruments },
    { toolId: SUBSYSTEMS_AND_TRL, values: sampleSubsystems },
    { toolId: DOE_PLAN, values: sampleDoePlan },
  ])

  for (const { toolId, values } of proofAnswers) {
    await save(toolId, values)
  }
}
