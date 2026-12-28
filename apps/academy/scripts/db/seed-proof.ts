import type { ActionContext } from "@imhogen/engine/context"
import type { ToolRecord } from "@imhogen/engine/records/record"

import type { JsonObject } from "@/db/schema"
import { AT_MOST, BETWEEN } from "@/lib/spec-lists"
import { routes } from "@/lib/project-routes"
import {
  DOE_PLAN,
  INSTRUMENT_LOG,
  POC_EVAL,
  PRE_TRIAL,
  PROOF_AND_BOUNDARY,
  RIG_AND_BOM,
  SUBSYSTEMS_AND_TRL,
  TRIAL_LOG,
} from "@/lib/tool-id"
import { samplePartsDrawing } from "@/samples/parts"
import { phaseOfRoute } from "@/lib/project-routes"
import { NAMED_DOMAINS, PASS } from "@/workbooks/04G/pre-trial-tables"
import { LOCKED } from "@/workbooks/04G/proof-tables"
import {
  CLOSED,
  MINOR,
  RUN,
  VALUE,
} from "@/workbooks/04G/trial-tables"
import { NO, OPEN, YES } from "@/workbooks/settled-tables"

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

const THESIS = phaseOfRoute("AC-RD", "04H")!.name

const rigInputRows = [
  ["Solar In", "kW"],
  ["Biomass In", "kW"],
] as const

const trialRows = [
  [
    "Baseline Steady Hybrid (50% Solar / 50% Biomass)",
    "DEM-01, DEM-02, DEM-03",
    "2026-12-14",
    [6.0, 6.0],
    { "DEM-01": 139.5, "DEM-02": 11.8, "DEM-03": 3.88 },
  ],
  [
    "Solar Cloud Drop -60% (Gasifier Auto-Ramp)",
    "DEM-01, DEM-02, DEM-03",
    "2026-12-14",
    [2.4, 9.8],
    { "DEM-01": 137.2, "DEM-02": 12.1, "DEM-03": 3.96 },
  ],
  [
    "Solar Recovery +60% (Gasifier Turndown)",
    "DEM-01, DEM-02, DEM-03",
    "2026-12-14",
    [6.2, 5.8],
    { "DEM-01": 141.8, "DEM-02": 11.5, "DEM-03": 3.82 },
  ],
  [
    "Peak Feed +10% (38.5 kg/hr Wet Mash)",
    "DEM-01, DEM-02, DEM-03",
    "2026-12-14",
    [6.0, 7.2],
    { "DEM-01": 138.4, "DEM-02": 12.2, "DEM-03": 3.91 },
  ],
  [
    "Low Solar / 80% Biomass Night-Mode Sim",
    "DEM-01, DEM-02, DEM-03",
    "2026-12-15",
    [1.5, 10.6],
    { "DEM-01": 140.2, "DEM-02": 11.9, "DEM-03": 3.94 },
  ],
  [
    "30-Min Continuous Endurance & Flour Taint Check",
    "DEM-01, DEM-02, DEM-03, DEM-04, DEM-05",
    "2026-12-15",
    [5.8, 6.4],
    {
      "DEM-01": 140.6,
      "DEM-02": 11.6,
      "DEM-03": 3.85,
      "DEM-04": 42,
      "DEM-05": 35.2,
    },
  ],
] as const

const issueRows = [
  [
    "TRL-02, ARC-02",
    "Manual primary air damper lagged 45 s during cloud drop",
    "Added calibrated 3-notch quadrant stop for faster ramp",
    YES,
    "TE",
    MINOR,
    CLOSED,
  ],
  [
    "TRL-04, ARC-05",
    "Slight wet-mash bridging at 38.5 kg/hr peak feed",
    "Added 15° polytetrafluoroethylene (PTFE) liner strip",
    YES,
    "TE",
    MINOR,
    CLOSED,
  ],
  [
    "TRL-06, ARC-04",
    "Minor dust puff at mini-cyclone collection jar gasket",
    "Replaced silicone O-ring & added toggle latch",
    YES,
    "TE",
    MINOR,
    CLOSED,
  ],
] as const

function buildReadings(overrideMoisture?: number) {
  const cells: Record<string, Record<string, { [VALUE]: number }>> = {}

  trialRows.forEach(([, , , , readings], index) => {
    for (const [critId, value] of Object.entries(readings)) {
      const shown =
        overrideMoisture !== undefined && index === 3 && critId === "DEM-02"
          ? overrideMoisture
          : value

      cells[critId] = {
        ...cells[critId],
        [`#${index}`]: { [VALUE]: shown },
      }
    }
  })

  return cells
}

const buildInputsSet = () => ({
  own: {},
  cells: Object.fromEntries(
    rigInputRows.map((_, input) => [
      `#${input}`,
      Object.fromEntries(
        trialRows.map(([, , , inputs], trial) => [
          `#${trial}`,
          { [VALUE]: inputs[input]! },
        ])
      ),
    ])
  ),
})

// P7.4 with all 6 trials passed and all 3 issues closed.
export const sampleTrials: JsonObject = {
  rigInputs: rigInputRows.map(([name, unit]) => ({ name, unit })),
  trials: trialRows.map(([scenario, criteriaList, trialDate]) => ({
    scenario,
    criteria: criteriaList,
    ran: RUN,
    trialDate,
  })),
  inputsSet: buildInputsSet(),
  readings: { own: {}, cells: buildReadings() },
  chartCriterion: "DEM-01 Drying Air Stability Under Cloud Transient",
  issues: issueRows.map(
    ([links, observed, modification, retested, owner, impact, status]) => ({
      links,
      observed,
      modification,
      retested,
      owner,
      impact,
      status,
    })
  ),
}

// P7.4 with TRL-04 moisture at 13.1% WB (Fail) and ISS-P02 open.
export const sampleFailedTrials: JsonObject = {
  ...sampleTrials,
  readings: { own: {}, cells: buildReadings(13.1) },
  issues: issueRows.map(
    (
      [links, observed, modification, retested, owner, impact, status],
      index
    ) =>
      index === 1
        ? {
            links,
            observed,
            modification: "",
            retested: NO,
            owner,
            impact: MINOR,
            status: OPEN,
          }
        : { links, observed, modification, retested, owner, impact, status }
  ),
}

const ALL_TRIALS = "TRL-01, TRL-02, TRL-03, TRL-04, TRL-05, TRL-06"

const evalRows = [
  [
    "Hybrid Thermal Stability",
    ALL_TRIALS,
    "6/6 trials held 137–142 °C under -60% solar drop",
    "Automated PID louver actuator",
    4,
    NEW_LINE,
  ],
  [
    "Single-Pass Flash Drying",
    ALL_TRIALS,
    "Exit moisture 11.5–12.2% WB @ 35 kg/hr",
    "Scale-up to 1,000 kg/hr residence",
    4,
    NEW_LINE,
  ],
  [
    "Tar-Free Indirect Heating",
    "TRL-06",
    "Zero smoke taint; HX isolated flue gas cleanly",
    "500-hr fouling & cleaning cycle",
    4,
    NEW_LINE,
  ],
  [
    "Wet-Mash Dispersion",
    "TRL-04",
    "PTFE liner eliminated bridging at 38.5 kg/hr",
    "Sanitary SS316L industrial auger",
    4,
    PRODUCT,
  ],
  [
    "Production Readiness",
    "TRL-06",
    "Explicitly NOT TRL 7-9; breadboard rig only",
    "Requires AC-PD & AC-PR execution",
    4,
    THESIS,
  ],
] as const

// P7.5 with all 5 capabilities at TRL 4 and verified.
export const sampleEval: JsonObject = {
  evaluations: evalRows.map(
    ([capability, shownBy, evidence, gap, achievedTrl, routeNext]) => ({
      capability,
      shownBy,
      evidence,
      gap,
      achievedTrl,
      routeNext,
      verified: YES,
    })
  ),
}

// P7.5 when TRL-04 misses exit moisture: EVL-01, EVL-02 and EVL-04 at TRL 3 (avg 3.4, 2 of 5 at target).
export const sampleFailedEval: JsonObject = {
  evaluations: evalRows.map(
    ([capability, shownBy, evidence, gap, achievedTrl, routeNext], index) => {
      if (index === 0) {
        return {
          capability,
          shownBy,
          evidence:
            "Air temperature stayed within 137–142 °C under -60% solar drop, but peak-feed run TRL-04 missed exit moisture",
          gap,
          achievedTrl: 3,
          routeNext,
          verified: YES,
        }
      }

      if (index === 1) {
        return {
          capability,
          shownBy,
          evidence:
            "Five trials exited at 11.5–12.1% WB, while peak-feed run TRL-04 exited at 13.1% WB above the 12.5% WB limit",
          gap,
          achievedTrl: 3,
          routeNext,
          verified: YES,
        }
      }

      if (index === 3) {
        return {
          capability,
          shownBy,
          evidence:
            "Wet-mash bridging persisted at 38.5 kg/hr peak feed in TRL-04, raising exit moisture to 13.1% WB",
          gap,
          achievedTrl: 3,
          routeNext,
          verified: YES,
        }
      }

      return {
        capability,
        shownBy,
        evidence,
        gap,
        achievedTrl,
        routeNext,
        verified: YES,
      }
    }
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
  { toolId: TRIAL_LOG, values: sampleTrials },
  { toolId: POC_EVAL, values: sampleEval },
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
