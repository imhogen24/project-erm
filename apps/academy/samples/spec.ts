import type { JsonObject } from "@/db/schema"
import { AT_LEAST, AT_MOST, BETWEEN, EXACTLY, IS } from "@/lib/spec-lists"
import { CLOSED, VERIFIED } from "@/workbooks/02A/fixed-rows"

// The requirements and the design specification of the cassava peeler and grater as
// workbook 02A has them, tabs P1.3 to P1.6. The app gives the IDs, so the rows are
// in the order of the sheet and hold none. The life phases have their full names.
// A target of the sheet that holds more than one number is several rows: the ones
// after DS-018.

type Requirement = [
  about: string,
  statement: string,
  priority: "F" | "S" | "W",
  rationale: string,
]

const requirementsOf = (about: string, rows: Requirement[]): JsonObject => ({
  requirements: rows.map(([what, statement, priority, rationale]) => ({
    [about]: what,
    statement,
    priority,
    rationale,
    status: VERIFIED,
  })),
})

export const sampleLifePhaseReqs = requirementsOf("lifePhase", [
  [
    "7. Operation / Use",
    "System shall peel and grate fresh cassava tubers at >=150 kg/hr continuous throughput.",
    "F",
    "Cooperative throughput target",
  ],
  [
    "7. Operation / Use",
    "System shall limit useful cassava flesh peel loss to <=10% by mass.",
    "F",
    "Yield protection for processor",
  ],
  [
    "7. Operation / Use",
    "System shall produce uniform grated mash particle size suitable for pressing.",
    "S",
    "Consistent gari/flour quality",
  ],
  [
    "8. Maintenance / Repair",
    "System shall permit tool-assisted drum, grater, and liner washdown in <=20 min.",
    "F",
    "Daily food hygiene compliance",
  ],
  [
    "2. Material Sourcing",
    "All non-food-contact structural and drive components shall use locally available COTS stock.",
    "S",
    "Local spare-part maintainability",
  ],
  [
    "3. Mfg / Fabrication",
    "Frame and hoppers shall be fabricable using standard workshop cutting, bending, and welding.",
    "F",
    "Campus & local shop capability",
  ],
  [
    "4. Assembly",
    "Drive belts, bearings, and guards shall assemble/disassemble with standard metric hand tools.",
    "S",
    "Rapid assembly & repair",
  ],
  [
    "5. Transportation",
    "Assembled machine shall withstand unpaved road transport vibration without structural shift.",
    "S",
    "Site delivery reliability",
  ],
  [
    "6. Installation",
    "Machine shall operate safely on a standard 220–240V 50Hz single-phase grounded outlet.",
    "F",
    "Rural shed power availability",
  ],
  [
    "7. Operation / Use",
    "Operator feed hopper height shall remain ergonomic (<=1,150 mm) for standing loading.",
    "S",
    "Operator fatigue reduction",
  ],
  [
    "9. Storage / Idle",
    "All external surfaces shall resist humid ambient corrosion during idle periods.",
    "S",
    "Multi-year service life",
  ],
  [
    "10. Disposal / Recycling",
    "At least 85% of machine mass shall consist of separable recyclable metals.",
    "W",
    "End-of-life sustainability",
  ],
])

export const sampleSystemReqs = requirementsOf("systemElement", [
  [
    "Material Input",
    "Accept unpeeled cassava tubers 40–120 mm diameter and 100–350 mm length.",
    "F",
    "LP-001 / Local tuber variance",
  ],
  [
    "Energy Input",
    "Operate from 220–240V AC 50Hz single-phase supply with <=1.5 kW motor rating.",
    "F",
    "LP-009 / Single-phase grid limit",
  ],
  [
    "Material Output",
    "Discharge peeled tubers and grated mash through separate hygienic chutes without cross-mixing.",
    "F",
    "LP-002 / Food-grade separation",
  ],
  [
    "Material Output",
    "Separate abrasive peelings and wash water into a dedicated lower waste collection chute.",
    "S",
    "LP-002 / Clean floor & feed recovery",
  ],
  [
    "Operator (TS)",
    "Maintain >=2.0 Factor of Safety on main rotating peeler and grater shafts under peak jam load.",
    "F",
    "Structural & fatigue integrity",
  ],
  [
    "Operator (TS)",
    "Provide sealed IP55+ pillow-block bearings isolated from cassava starch slurry.",
    "F",
    "LP-004 / Prevent bearing seizure",
  ],
  [
    "Operator (HuS)",
    "Require <=40 N manual force to open washdown access covers and adjust belt tension.",
    "S",
    "LP-004 / Ergonomic servicing",
  ],
  [
    "Operator (IS)",
    "Include prominent Emergency Stop button arresting drum rotation within <=3.0 seconds.",
    "F",
    "Operator laceration prevention",
  ],
  [
    "Operator (AEnv)",
    "Limit airborne acoustic noise at 1.0 m operator position to <=78 dBA under load.",
    "S",
    "OSH hearing safety",
  ],
  [
    "Process (TrfP)",
    "Achieve abrasive drum surface speed of 4.5–6.5 m/s and grater speed of 1,200–1,450 rpm.",
    "S",
    "LP-001, LP-003 / Optimal peel & grate",
  ],
  [
    "Operator (MgtS)",
    "Keep total prototype Bill of Materials (BOM) cost <=GHS 4,800.",
    "F",
    "Buyer CAPEX ceiling",
  ],
  [
    "Operator (TS)",
    "Keep overall machine footprint <=1,200 x 800 x 1,200 mm and mass <=110 kg.",
    "S",
    "LP-008 / Workshop & transport fit",
  ],
])

export const sampleEnvRegReqs = requirementsOf("domain", [
  [
    "Food Hygiene",
    "All food-contact hoppers, drums, grater plates, and chutes shall be AISI 304 stainless steel.",
    "F",
    "Food safety & acid/starch corrosion",
  ],
  [
    "Machinery Guarding",
    "All V-belt drives, pulleys, and rotating drums shall have enclosed guards per ISO 12100.",
    "F",
    "Zero nip-point or blade exposure",
  ],
  [
    "Electrical Safety",
    "Motor, switchbox, and wiring shall meet IP55 wet-washdown protection with earth bonding.",
    "F",
    "Prevent shock during washdown",
  ],
  [
    "Sanitation Geometry",
    "Internal food-zone welds shall be ground smooth with zero dead crevices for starch buildup.",
    "S",
    "Rapid sanitation & bacterial control",
  ],
  [
    "Lubrication Safety",
    "Drive bearings shall use food-grade grease seals preventing lubricant contact with mash.",
    "F",
    "Zero chemical contamination",
  ],
  [
    "Acoustic / Vibration",
    "Operating noise <=78 dBA and frame vibration velocity <=4.5 mm/s RMS.",
    "S",
    "Occupational health compliance",
  ],
  [
    "Safety Labeling",
    "Permanent pictorial hazard decals (pinch, rotating drum, 230V, E-Stop) at point of use.",
    "F",
    "ISO 7010 operator clarity",
  ],
  [
    "EOL Recyclability",
    "Fastened modular joints preferred over permanent welds on non-sealed covers for >=85% recycling.",
    "W",
    "Environmental sustainability",
  ],
])

type Specification = [
  property: string,
  parameter: string,
  priority: "F" | "S" | "W",
  target: JsonObject,
  unit: string,
  method: string,
  sources: string,
]

const specifications: Specification[] = [
  // DS-001
  [
    "Pr1 Function",
    "Continuous cassava peeling & grating throughput",
    "F",
    { comparison: AT_LEAST, target: 150 },
    "kg/hr",
    "Timed batch weigh test",
    "LP-001",
  ],
  // DS-002
  [
    "Pr1 Function",
    "Maximum useful tuber flesh peel loss",
    "F",
    { comparison: AT_MOST, target: 10 },
    "% mass",
    "Pre/post-peel mass balance",
    "LP-002",
  ],
  // DS-003
  [
    "Pr2 Func-Determ",
    "Grated cassava mash particle size (D90)",
    "S",
    { comparison: AT_MOST, target: 2.5 },
    "mm",
    "Sieve aperture analysis",
    "LP-003",
  ],
  // DS-004
  [
    "Pr2 Func-Determ",
    "Acceptable input tuber diameter range",
    "F",
    { comparison: BETWEEN, target: 40, upTo: 120 },
    "mm",
    "Caliper gauge batch check",
    "SR-001",
  ],
  // DS-005
  [
    "Pr3 Operational",
    "Peeler abrasive drum surface speed",
    "S",
    { comparison: BETWEEN, target: 4.5, upTo: 6.5 },
    "m/s",
    "Optical tachometer + calc",
    "SR-010",
  ],
  // DS-006
  [
    "Pr3 Operational",
    "Grater rotor nominal rotational speed",
    "S",
    { comparison: EXACTLY, target: 1350 },
    "rpm",
    "Optical tachometer",
    "SR-010",
  ],
  // DS-007
  [
    "Pr4 Ergonomic",
    "Feed hopper loading height above floor",
    "S",
    { comparison: AT_MOST, target: 1150 },
    "mm",
    "Tape measure on GA",
    "LP-010",
  ],
  // DS-008
  [
    "Pr4 Ergonomic",
    "Washdown & liner/blade swap turnaround time",
    "F",
    { comparison: AT_MOST, target: 20 },
    "min",
    "Timed maintenance trial",
    "LP-004",
  ],
  // DS-009
  [
    "Pr5 Safety/Reg",
    "Food-contact material grade (hoppers, drum, chutes)",
    "F",
    { comparison: IS, targetText: "AISI 304" },
    "grade",
    "Mill cert / XRF check",
    "ER-001",
  ],
  // DS-010
  [
    "Pr5 Safety/Reg",
    "Emergency stop drum arrest time",
    "F",
    { comparison: AT_MOST, target: 3 },
    "s",
    "Stopwatch / tach coast-down",
    "SR-008",
  ],
  // DS-011
  [
    "Pr5 Safety/Reg",
    "Drive & electrical enclosure ingress rating",
    "F",
    { comparison: IS, targetText: "IP55" },
    "rating",
    "Component datasheet",
    "ER-003",
  ],
  // DS-012
  [
    "Pr5 Safety/Reg",
    "Maximum airborne noise at 1.0 m operator position",
    "S",
    { comparison: AT_MOST, target: 78 },
    "dBA",
    "Sound level meter",
    "SR-009",
  ],
  // DS-013
  [
    "Pr6 Mfg/Assy",
    "Minimum shaft Factor of Safety (peak jam load)",
    "F",
    { comparison: AT_LEAST, target: 2 },
    "ratio",
    "Hand calc + ASME V&V 10 FEA",
    "SR-005",
  ],
  // DS-014
  [
    "Pr6 Mfg/Assy",
    "Maximum machine length",
    "S",
    { comparison: AT_MOST, target: 1200 },
    "mm",
    "CAD GA & tape check",
    "SR-012",
  ],
  // DS-015
  [
    "Pr6 Mfg/Assy",
    "Maximum total assembled machine mass",
    "S",
    { comparison: AT_MOST, target: 110 },
    "kg",
    "CAD mass + platform scale",
    "SR-012",
  ],
  // DS-016
  [
    "Pr7 Economic",
    "Maximum motor draw",
    "F",
    { comparison: AT_MOST, target: 1.5 },
    "kW",
    "Motor nameplate & clamp",
    "SR-002",
  ],
  // DS-017
  [
    "Pr7 Economic",
    "Target prototype Bill of Materials (BOM) ceiling",
    "F",
    { comparison: AT_MOST, target: 4800 },
    "GHS",
    "Master BOM roll-up (P5)",
    "SR-011",
  ],
  // DS-018
  [
    "Pr8/9 EOL & Eco",
    "Recyclable metallic mass fraction at end of life",
    "W",
    { comparison: AT_LEAST, target: 85 },
    "% mass",
    "BOM material breakdown",
    "ER-008",
  ],
  // DS-019
  [
    "Pr6 Mfg/Assy",
    "Maximum machine width",
    "S",
    { comparison: AT_MOST, target: 800 },
    "mm",
    "CAD GA & tape check",
    "SR-012",
  ],
  // DS-020
  [
    "Pr6 Mfg/Assy",
    "Maximum machine height",
    "S",
    { comparison: AT_MOST, target: 1200 },
    "mm",
    "CAD GA & tape check",
    "SR-012",
  ],
  // DS-021
  [
    "Pr7 Economic",
    "Electrical supply voltage",
    "F",
    { comparison: BETWEEN, target: 220, upTo: 240 },
    "V",
    "Motor nameplate & clamp",
    "SR-002",
  ],
]

type Conflict = [
  specs: string,
  tradeOff: string,
  impact: "High" | "Medium" | "Low",
  resolution: string,
  owner: string,
]

const conflicts: Conflict[] = [
  [
    "DS-009, DS-017",
    "Full AISI 304 frame exceeds GHS 4,800 BOM ceiling.",
    "High",
    "Use AISI 304 for all food-contact zones; powder-coated RHS for external frame.",
    "DE, AN",
  ],
  [
    "DS-001, DS-016",
    "Combined simultaneous peeling & grating peaks >1.5 kW.",
    "Medium",
    "Provide mechanical dog-clutch or staged belt engagement between stages.",
    "DE",
  ],
  [
    "DS-008, ER-002",
    "Bolted full guards slow daily washdown access.",
    "Medium",
    "Use hinged tool-less captive-latch guards with safety interlock switch.",
    "CA, TE",
  ],
]

export const sampleSpec: JsonObject = {
  specifications: specifications.map(
    ([property, parameter, priority, target, unit, method, sources]) => ({
      property,
      parameter,
      priority,
      ...target,
      unit,
      method,
      sources,
    })
  ),
  conflicts: conflicts.map(([specs, tradeOff, impact, resolution, owner]) => ({
    specs,
    tradeOff,
    impact,
    resolution,
    owner,
    status: CLOSED,
    verified: "Yes",
  })),
}
