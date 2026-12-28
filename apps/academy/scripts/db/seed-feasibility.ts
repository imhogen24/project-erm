import type { JsonObject } from "@/db/schema"
import {
  REQS_AND_CONSTRAINTS,
  SUBSYSTEMS_AND_TRL,
  TRADE_STUDY_AND_SUPPLY,
} from "@/lib/tool-id"
import {
  FEASIBILITY_RESULT,
  NOT_FEASIBLE,
  TOO_LITTLE_EVIDENCE,
} from "@/workbooks/04E/verdicts"

// The sheet's sample of 04E, P5.1 to P5.3: the filled rows of their tables. The app gives
// the IDs as it saves them, and P5.3 names the approaches by them.

const requirementRows = [
  [
    "Throughput Capacity",
    "Continuous dry-flour output on wet-season cassava mash (42% -> 12% WB)",
    ">= 1,000 kg/hr",
    "OBJ-01",
    "Mass/Energy Balance + PoC",
    "Met",
  ],
  [
    "Thermal / Hygiene",
    "Indirect flue-gas heat exchange; zero smoke/soot contact with cassava flour",
    "0 ppm Flue Contact",
    "BND-03",
    "Heat Exchanger Spec + Test",
    "Conditional",
  ],
  [
    "Capital Budget",
    "Installed equipment CAPEX within agro-processor cooperative financing ceiling",
    "<= GHS 265,000",
    // The sheet names its own Document Control, which is no row of an earlier phase.
    "",
    "Vendor Quote & BOM",
    "Met",
  ],
  [
    "Fuel & Energy",
    "Solar-thermal pre-heat >= 35% of thermal duty; biomass peel/woodchip backup",
    ">= 35% Solar Share",
    "CRT-02",
    "P6 Gasifier + Solar Log",
    "Conditional",
  ],
  [
    "Product Quality",
    "Final HQCF moisture <= 12.0% WB with starch gelatinization < 5%",
    "<= 12.0% WB / <5%",
    "EVD-02",
    "P6 Moisture & Lab Assay",
    "Conditional",
  ],
  [
    "Local Maintainability",
    "Fabricable in Tier-2 local welding/machining shop; COTS bearings & blowers",
    ">= 75% Local Content",
    "CRT-05",
    "Shop Capability Audit",
    "Met",
  ],
] as const

const approachRows = [
  [
    "Hybrid Solar-Thermal + Biomass Gasifier",
    "Evacuated-tube solar air pre-heat (40-75 C) + cassava-peel gasifier HX (140 C)",
    "ALT-03",
    245_000,
    "Lowest fuel OPEX; 24/7 continuity",
    "Gasifier tar fouling & HX scaling",
    "Primary",
  ],
  [
    "Pure Biomass Gasifier Flash Dryer",
    "100% biomass-fired indirect air heater + pneumatic flash drying column",
    "ALT-02",
    185_000,
    "Lowest CAPEX; simple thermal train",
    "High peel/woodchip consumption",
    "Fallback",
  ],
  [
    "Diesel-Fired Direct-Heat Flash Dryer",
    "Imported diesel burner + direct-contact pneumatic drying duct",
    "ALT-01",
    220_000,
    "High TRL (TRL 8); compact footprint",
    "Severe diesel OPEX & soot risk",
    "Baseline",
  ],
] as const

const subsystemRows = [
  [
    "Evacuated-Tube Solar Air Pre-Heater",
    "Pre-heats ambient air from 28 C to 65-75 C before gasifier HX",
    6,
    7,
    "COTS Tubes + Local Duct",
    "P7 PoC",
  ],
  [
    "Downdraft Biomass Gasifier Burner",
    "Converts dried cassava peel & woodchips into clean producer gas",
    4,
    6,
    "Custom Local Weldment",
    "P6 Exp Test",
  ],
  [
    "Shell-and-Tube Flue-to-Air HX",
    "Transfers heat to process air at <= 140 C with 0 ppm soot ingress",
    5,
    6,
    "Local SS304 Fabrication",
    "P7 PoC",
  ],
  [
    "Pneumatic Flash Column & Cyclone",
    "Flashes wet mash (42% -> 12% WB) in < 4 s residence time",
    6,
    7,
    "Local Rolled SS304",
    "P7 PoC",
  ],
  [
    "Twin-Screw Wet-Mash Feeder",
    "Meters cohesive 42% WB mash into hot air stream without bridging",
    5,
    6,
    "Machined Local Auger",
    "P6 Exp Test",
  ],
  [
    "PLC Temp & Damper Modulator",
    "Modulates biomass air intake to hold 140 +/- 3 C under cloud transients",
    7,
    8,
    "COTS PLC + PID Loop",
    "COTS Verified",
  ],
] as const

const gapRows = [
  [
    "SUB-02",
    "Tar condensation rate of cassava-peel gasifier below 60% turndown",
    "HX fouling & unplanned shutdowns",
    "10-run DoE tar & syngas calorimetry",
    "TE",
    "Routed to P6",
  ],
  [
    "SUB-05",
    "Screw feeder bridging torque on 42% WB grated cassava mash",
    "Flash column starvation / scorching",
    "Benchtop auger torque & feed-rate trial",
    "TE",
    "Routed to P6",
  ],
  [
    "SUB-01, SUB-03",
    "Transient solar-to-biomass damper response during 50% cloud drop",
    "Moisture spikes > 12.0% WB",
    "Bench-scale coupled PoC demonstrator",
    "DE",
    "Routed to P7",
  ],
  [
    "SUB-04",
    "Cyclone fines carryover loss for < 150 micron HQCF particles",
    "Yield loss > 2.5% dry solids",
    "Pilot cyclone efficiency & sieve test",
    "AN",
    "Routed to P7",
  ],
] as const

const readinessRows = [
  [
    "Local Fabrication",
    "SS304 TIG rolling & mild-steel gasifier welding available at Kumasi/Tema shops",
    ">= 75% Local",
    "Verified",
    "DE",
    "Low",
  ],
  [
    "Biomass Feedstock",
    "On-site cassava peelings (20% wet waste) + dry sawdust buffer for rainy season",
    "30-Day Buffer",
    "Verified",
    "AN",
    "Medium",
  ],
  [
    "Food-Safety Hygiene",
    "Indirect shell-and-tube HX isolates flue gas; food-contact SS304 Ra <= 1.6 um",
    "0 ppm Flue",
    "Conditional",
    "DE",
    "Medium",
  ],
  [
    "Operator Skill",
    "Semi-automated PLC damper control requires 2-day operator training & SOPs",
    "2-Day Train",
    "Verified",
    "PL",
    "Low",
  ],
  [
    "Spares & Maintenance",
    "Standard blowers, Type-K thermocouples & V-belts stocked locally",
    "<= 48 hr MTTR",
    "Verified",
    "TE",
    "Low",
  ],
] as const

// What the rows say with a verdict other than the sheet's, by the place of the row.
type Changed = Readonly<Record<number, string>>

const requirementsWith = (
  statusOf: (status: string, index: number) => string,
  hasPicks: boolean
): JsonObject => ({
  requirements: requirementRows.map(
    ([dimension, requirement, target, upstream, method, status], index) => ({
      dimension,
      requirement,
      target,
      ...(hasPicks && upstream !== "" && { upstream }),
      method,
      status: statusOf(status, index),
      blocker: "No",
    })
  ),
  approaches: approachRows.map(
    ([concept, architecture, option, capex, strength, risk, selected]) => ({
      concept,
      architecture,
      ...(hasPicks && { option }),
      capex,
      strength,
      risk,
      selected,
    })
  ),
})

const subsystemsWith = (gapStatus: Changed): JsonObject => ({
  subsystems: subsystemRows.map(
    ([name, performs, current, target, supply, path]) => ({
      name,
      function: performs,
      current,
      target,
      supply,
      path,
    })
  ),
  gaps: gapRows.map(
    ([linked, uncertainty, impact, activity, owner, status], index) => ({
      linked,
      uncertainty,
      impact,
      activity,
      owner,
      status: gapStatus[index] ?? status,
    })
  ),
})

const tradeStudyWith = (
  statusOf: (status: string, index: number) => string
): JsonObject => ({
  capacity: 2400,
  costs: [
    { id: "SOL-01", fuel: 58 },
    { id: "SOL-02", fuel: 92 },
    { id: "SOL-03", fuel: 195 },
  ],
  readiness: readinessRows.map(
    ([dimension, assessment, target, status, owner, risk], index) => ({
      dimension,
      assessment,
      target,
      status: statusOf(status, index),
      owner,
      risk,
    })
  ),
})

const asInSheet = (status: string) => status

export const sampleRequirements = requirementsWith(asInSheet, true)

export const sampleSubsystems = subsystemsWith({})

export const sampleTradeStudy = tradeStudyWith(asInSheet)

// Where the sheet's rows would contradict the verdict.
const changedFor = new Map<
  string,
  { requirements?: Changed; gaps?: Changed; readiness?: Changed }
>([
  [
    TOO_LITTLE_EVIDENCE,
    { requirements: { 4: "Unverified" }, gaps: { 0: "Open" } },
  ],
  [
    NOT_FEASIBLE,
    { requirements: { 3: "Not Met" }, readiness: { 1: "Unverified" } },
  ],
])

// Complete answers for every screen of 04E that go with a verdict, for the seed and the
// tests. The earlier phases of their projects have no records, so no row picks one of
// theirs. The issue that builds P5.4 adds it here.
export function feasibilityAnswers(
  verdict: string,
  basis: string
): { toolId: string; values: JsonObject }[] {
  const changed = changedFor.get(verdict) ?? {}
  const isFeasible = verdict === "Feasible"

  const statusOf =
    (held: Changed = {}, settled: string) =>
    (status: string, index: number) =>
      held[index] ?? (isFeasible && status === "Conditional" ? settled : status)

  return [
    {
      toolId: REQS_AND_CONSTRAINTS,
      values: requirementsWith(statusOf(changed.requirements, "Met"), false),
    },
    {
      toolId: SUBSYSTEMS_AND_TRL,
      values: subsystemsWith(changed.gaps ?? {}),
    },
    {
      toolId: TRADE_STUDY_AND_SUPPLY,
      values: tradeStudyWith(statusOf(changed.readiness, "Verified")),
    },
    { toolId: FEASIBILITY_RESULT, values: { verdict, basis } },
  ]
}
