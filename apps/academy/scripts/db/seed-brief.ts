import type { JsonObject } from "@/db/schema"
import {
  activityColumns,
  boundaryRows,
  briefTexts,
  cycles,
  DONE,
  lifePhases,
  LOCKED,
  operatorColumns,
  planSteps,
  stakeholderClasses,
  statusKeyOf,
  VERIFIED,
} from "@/workbooks/02A/fixed-rows"

// The cassava peeler and grater as workbook 02A has it, tab by tab. Three things
// follow the app and not the sheet: a planning step is Done and never Approved,
// the owner and status of P2.8 are fixed, and both tables of the life phases
// have their full names.

// By the field, in the order of the sheet.
export const sampleTexts: Record<(typeof briefTexts)[number]["key"], string> = {
  problemStatement:
    "Manual cassava peeling and grating by small-scale processors causes 18–25% tuber flesh waste, severe hand fatigue/lacerations, and inconsistent mash particle size.",
  backgroundContext:
    "Rural & peri-urban agro-processing cooperatives in Ghana require a hygienic, locally maintainable 220–240V AC or dual-drive unit processing 150 kg/hr.",
  currentSolutions:
    "Imported industrial drum peelers (costly, poor spare parts) or manual knife peeling + separate belt-driven grater (slow, unsafe, high floor footprint).",
  gapIdentified:
    "No compact, food-grade AISI 304 integrated peeler-grater under GHS 4,800 BOM cost achieving <=10% peel loss and tool-free washdown in <=20 min.",
  primaryObjective:
    "Design a safe, hygienic integrated cassava peeler & grater delivering >=150 kg/hr throughput with <=10% peel loss and <=78 dBA noise.",
  secondaryObjectives:
    "Achieve Factor of Safety >=2.0 on main drum shaft, <=3 s emergency stop time, and modular blade/abrasive liner replacement in <=20 min.",
  successCriteria:
    "100% Fixed (F) specs met, Believe Score >=0.80, 0 hard CAD clashes, Prototype BOM <=GHS 4,800, and AG-1..AG-7 CL3 Supervisor sign-off.",
}

// Who, what they need, and how much it counts.
const stakeholders: [string, string, "High" | "Medium"][] = [
  [
    "Agro-Processing Operator",
    "Safe feed hopper, low manual lift height, minimal vibration, fast washdown, <=78 dBA noise.",
    "High",
  ],
  [
    "Cooperative Owner / SME",
    "BOM <=GHS 4,800, >=150 kg/hr throughput, <=10% peel loss, low power draw (<=1.5 kW).",
    "High",
  ],
  [
    "Local Workshop Technician",
    "Standard metric fasteners, COTS pillow-block bearings, easy V-belt tensioning & drum swap.",
    "Medium",
  ],
  [
    "University / Local Fab Shop",
    "Standard sheet bending/MIG welding tolerances, minimal CNC lathe ops, off-the-shelf RHS frame.",
    "High",
  ],
  [
    "Food Safety & OSH Inspector",
    "AISI 304 food-contact surfaces, interlocked hopper/drum guards, grounded 230V IP55 motor.",
    "High",
  ],
  [
    "Gari/Flour Consumer & Env",
    "Zero grease/rust contamination in mash; clean peel waste chute for livestock feed recovery.",
    "Medium",
  ],
]

// What is in, what is out, and the constraint.
const boundary: [string, string, string][] = [
  [
    "Raw unpeeled cassava tubers -> Peeled tubers + grated mash + separated peelings",
    "Upstream washing/harvesting & downstream fermentation/roasting",
    "<=10% peel loss",
  ],
  [
    "220–240V 50Hz single-phase AC (<=1.5 kW) -> Mechanical drum/grater rotation",
    "Three-phase industrial grid or thermal drying energy",
    "<=1.5 kW draw",
  ],
  [
    "Operator ON/OFF, E-Stop, feed-gate setting -> Visual status & safety labels",
    "PLC/SCADA automation or IoT cloud telemetry",
    "Manual + E-Stop",
  ],
  [
    "Manual batch tuber loading, mash bin swap, daily washdown",
    "Continuous automated conveyor feeding",
    "1 operator",
  ],
]

export const sampleBrief: JsonObject = {
  ...sampleTexts,
  ...Object.fromEntries(
    briefTexts.map(({ key }) => [statusKeyOf(key), VERIFIED])
  ),
  stakeholders: stakeholderClasses.map((stakeholder, index) => {
    const [persona, needs, priority] = stakeholders[index]!

    return { stakeholder, persona, needs, priority, verified: "Yes" }
  }),
  boundary: boundaryRows.map((row, index) => {
    const [inScope, outOfScope, constraint] = boundary[index]!

    return { ...row, inScope, outOfScope, constraint, status: LOCKED }
  }),
}

// A row for each life phase, its cells in the order of the columns.
const activities = [
  [
    "Translate cassava processing need into specs & CAD",
    "Student Team <-> Academy Studio",
    "Campus studio; 16-wk semester",
    "Charter, standards",
    "PDS, CAD, BOM, 2D pack",
    "Skipping specs before CAD",
  ],
  [
    "Procure AISI 304 sheet, RHS steel, 1.5 kW motor, bearings",
    "Buyer <-> Local metal market",
    "Local stock & lead times",
    "BOM specs, quotes",
    "Raw stock & COTS parts",
    "Non-food-grade steel substitution",
  ],
  [
    "Cut, roll, TIG-weld drum & frame; machine shafts",
    "Fabricator <-> Campus workshop",
    "Standard workshop tolerances",
    "2D drawings, stock",
    "Machined & welded parts",
    "Weld distortion misaligning shaft",
  ],
  [
    "Assemble frame, peeler drum, grater disc, guards",
    "TE / CA <-> Sub-assemblies",
    "Benchtop; metric hand tools",
    "Parts, fasteners, BOM",
    "Assembled prototype",
    "Belt misalignment or guard rub",
  ],
  [
    "Transport unit from campus lab to test site",
    "Loader <-> Pickup / crate",
    "Unpaved roads, vibration",
    "Wrapped unit, crate",
    "Delivered unit at site",
    "Motor mount loosening in transit",
  ],
  [
    "Level on flat floor, plug into 230V AC grounded outlet",
    "Operator <-> Power mains",
    "Processing shed, 220–240V",
    "Unit, level, plug",
    "Commissioned machine",
    "Ungrounded outlet shock hazard",
  ],
  [
    "Load tubers into peeler, transfer to grater, collect mash",
    "Operator <-> Peeler & Grater",
    "Wet starch slurry, continuous",
    "Raw tubers, water",
    "Peeled tubers & mash",
    "Hand pinch or starch slip",
  ],
  [
    "Daily washdown, abrasive liner/blade swap, belt check",
    "Technician <-> Access panels",
    "Washdown hose, hand tools",
    "Detergent, spares",
    "Sanitized ready unit",
    "Trapped starch rotting in crevices",
  ],
  [
    "Dry & cover machine between weekly market batches",
    "Operator <-> Storage bay",
    "Humid ambient shed",
    "Cleaned dry unit",
    "Protected stored unit",
    "Surface corrosion on carbon parts",
  ],
  [
    "Disassemble steel frame, motor & copper windings at EOL",
    "Recycler <-> Retired unit",
    "Local scrap/recycling yard",
    "End-of-life unit",
    "Sorted steel & e-waste",
    "Mixed plastics hindering recycling",
  ],
]

const operators = [
  [
    "Student team (PL/DE/AN/CA)",
    "CAD/FEA workstation",
    "Campus studio",
    "Academy Studio / L03",
    "Supervisor CL3 Gates",
    "Unverified assumptions",
  ],
  [
    "Student buyer / lab tech",
    "Measurement gauges",
    "Local metal market",
    "Master BOM & quotes",
    "Dept. budget sign-off",
    "Material grade substitution",
  ],
  [
    "Workshop machinist / welder",
    "Lathe, MIG/TIG, shear",
    "Fabrication shop",
    "2D EDDMS drawings",
    "Shop safety permit",
    "Shaft runout / weld warp",
  ],
  [
    "Test & CAD students",
    "Torque & hand tools",
    "Assembly bench",
    "L0–L4 Assembly Tree",
    "Build deviation log",
    "Guard clearance errors",
  ],
  [
    "Handlers / driver",
    "Timber crate & straps",
    "Road shock & rain",
    "Packing checklist",
    "Delivery sign-off",
    "Vibration loosening",
  ],
  [
    "Technician / operator",
    "Spirit level & multimeter",
    "Wet floor, 230V grid",
    "Install checklist",
    "Commissioning record",
    "Electrical grounding",
  ],
  [
    "Agro-processor operator",
    "Peeler drum & grater disc",
    "Water, starch, noise",
    "Safety & feed labels",
    "Batch throughput log",
    "Blade/drum contact",
  ],
  [
    "Local mechanic / operator",
    "Wrenches, wash hose",
    "Washdown bay",
    "Maintenance SOP",
    "Service interval log",
    "Biofilm / trapped starch",
  ],
  [
    "Operator",
    "Protective cover",
    "Humid shed",
    "Storage tag",
    "Asset register",
    "Corrosion",
  ],
  [
    "Scrap technician",
    "Disassembly tools",
    "Recycling yard",
    "Material ID tags",
    "EOL disposal log",
    "Unrecyclable composites",
  ],
]

const phaseRows = (
  columns: typeof activityColumns | typeof operatorColumns,
  cells: string[][]
) =>
  lifePhases.map((lifePhase, row) => ({
    lifePhase,
    ...Object.fromEntries(
      columns.map(({ key }, column) => [key, cells[row]![column]!])
    ),
  }))

export const sampleLifePhases: JsonObject = {
  activities: phaseRows(activityColumns, activities),
  operators: phaseRows(operatorColumns, operators),
}

// What is done, what comes out of it, and who does it.
const steps: [string, string, string][] = [
  [
    "Categorize cassava peeling/grating TrfP & M/E/I/L boundary",
    "Process class + TrfS boundary",
    "DE",
  ],
  [
    "Select top-down modular architecture (Peeler + Grater + Frame)",
    "Selected modular strategy",
    "DE",
  ],
  [
    "Assess L11 technical complexity, novelty & food-safety risk",
    "Difficulty: Medium",
    "PL, AN",
  ],
  [
    "Assign P1–P7 Linear Issues across PL, DE, AN, CA, TE roles",
    "Team RACI matrix",
    "PL",
  ],
  [
    "Align CATK1–CATK5 phases to 16-week academic sprint cycles",
    "16-Week Cycle Schedule",
    "PL",
  ],
  [
    "Establish GHS 4,800 prototype BOM budget ceiling",
    "BOM ceiling: GHS 4,800",
    "PL, TE",
  ],
  [
    "Lock EDDMS 2D drafting & Giesecke thesis report templates",
    "Thesis & EDDMS pack",
    "PL, CA",
  ],
  [
    "Supervisor CL3 review of Master Spec & Strategy (AG-1)",
    "Approved AG-1 Baseline",
    "SUP",
  ],
]

export const samplePlan: JsonObject = {
  steps: planSteps.map((step, index) => {
    const [description, output, owner] = steps[index]!

    // P2.8 brings its own status.
    return { description, output, owner, status: DONE, ...step }
  }),
}

// The start week, the end week, the hours and who leads.
const plan: [number, number, number, string][] = [
  [1, 2, 24, "PL, DE"],
  [3, 5, 36, "DE"],
  [6, 8, 42, "DE, AN"],
  [9, 11, 44, "AN, CA"],
  [12, 16, 48, "PL, TE"],
]

export const sampleCycles: JsonObject = {
  cycles: cycles.map(({ cycle, scope, exitGate }, index) => {
    const [startWeek, endWeek, hours, leadRole] = plan[index]!

    return { cycle, scope, exitGate, startWeek, endWeek, hours, leadRole }
  }),
}
