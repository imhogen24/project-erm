import type { JsonObject } from "@/db/schema"

// The sheet's sample of 04A, P1.1 and P1.2: the filled rows of its tables, with the
// answers that name this project's own supervisor, form and phases. The app gives
// the IDs as it saves them.

const problems = [
  [
    "Sun-dried cassava mash takes 36–48 hrs and develops mold/aflatoxin in rainy season.",
    "Predictable, weather-independent moisture reduction from 45% WB to <=10% WB in <15 s.",
    "Install a 150 kVA diesel electric flash dryer.",
    "Drying kinetics & sorption isotherm curve at 110–150°C.",
    "Critical",
  ],
  [
    "High diesel fuel spend (>GHS 450/ton flour) makes small-scale HQCF uncompetitive.",
    "Maximize thermal energy recovery using low-cost agricultural biomass & solar pre-heating.",
    "Use imported gas-fired burner without heat recovery.",
    "Biomass combustor efficiency & solar collector ΔT data.",
    "High",
  ],
  [
    "Flash-dried flour scorches (>15% gelatinization) when feed moisture fluctuates.",
    "Control air-to-solids mass ratio and residence time across 40–50% wet cake feed.",
    "Fixed-speed blower with manual damper.",
    "Critical moisture & starch gelatinization temp threshold.",
    "High",
  ],
  [
    "Operators lack real-time exit moisture feedback, causing re-drying batches.",
    "Low-cost, rapid exit-moisture proxy correlation (outlet air RH/Temp vs. cake MC).",
    "Import inline NIR moisture analyzer (>$12,000).",
    "Empirical correlation between outlet air T/RH & flour MC.",
    "Medium",
  ],
] as const

const gaps = [
  [
    "PRB-01",
    "Thin-layer & pneumatic drying rate constants (k, n) for local TME-419 cassava mash.",
    "Lab Thermogravimetric / Bench Test",
    "P6",
    "Over/under-sized flash dryer duct length.",
    "High",
  ],
  [
    "PRB-02",
    "Hourly solar irradiance & palm-kernel-shell (PKS) calorific variability in Ashanti region.",
    "Field & Met Data + Lit Review",
    "P2",
    "Insufficient thermal duty during cloudy wet season.",
    "High",
  ],
  [
    "PRB-03",
    "Starch gelatinization onset temperature at 35–48% wet-basis cassava moisture.",
    "Literature & DSC Benchmark",
    "P3",
    "Product scorching & off-spec HQCF viscosity.",
    "Critical",
  ],
  [
    "PRB-04",
    "Psychrometric correlation between cyclone exhaust T/RH and final flour moisture (%).",
    "Empirical Calibration Curve",
    "P6",
    "High batch rejection rate at bagging.",
    "Medium",
  ],
] as const

const stakeholders = [
  [
    "Faculty Supervisor (Dr. K. Mensah-Bonsu)",
    "CL3 Gatekeeper",
    "Validates research rigor, methodology & Go/No-Go criteria.",
    "Weekly Gate",
    "Yes",
  ],
  [
    "Host Agro-Processor (Kumasi Mill)",
    "Domain Partner",
    "Provides wet cassava cake samples, fuel cost & site constraints.",
    "Field Visit",
    "Yes",
  ],
  [
    "Dept. Thermofluids Lab Tech",
    "Consulted",
    "Confirms moisture analyzer, anemometer & oven test slots.",
    "Lab Booking",
    "No",
  ],
  [
    "Student Research Lead (PL)",
    "CL2 Executor",
    "Synthesizes problem brief, assumptions & RQs.",
    "Daily Sprint",
    "Yes",
  ],
  [
    "Downstream Process Lead (AC-PR)",
    "Recipient",
    "Receives verified kinetics & feasibility verdict for P3 MEB.",
    "Handoff Gate",
    "No",
  ],
] as const

const boundaries = [
  [
    "Feedstock & Moisture Scope",
    "Cassava mash (TME-419), 42–48% WB -> <=10% WB.",
    "Other root crops (yam/sweet potato) & upstream peeling.",
    "Food-grade HQCF",
    "Host Mill",
  ],
  [
    "Thermal Energy Domain",
    "Solar air pre-heater + PKS biomass heat exchanger sizing basis.",
    "Detailed mechanical CAD & structural FEA of combustor.",
    "Route CAD to a product design project",
    "Policy S01",
  ],
  [
    "Experimental Scale",
    "Bench-scale 5 kg/hr kinetic rig & lab moisture testing.",
    "Full 1,000 kg/hr plant P&IDs, HAZOP & civil works.",
    "Route plant to a process design project",
    "Policy S01",
  ],
  [
    "Economic Boundary",
    "Fuel cost per kg water evaporated & payback sensitivity.",
    "Commercial contracting, client invoicing & procurement.",
    "Academic budget cap",
    "Project form",
  ],
] as const

export const sampleProblems: JsonObject = {
  problems: problems.map(
    ([symptom, need, solution, evidenceGap, severity]) => ({
      symptom,
      need,
      solution,
      biasRemoved: "Yes",
      evidenceGap,
      severity,
      status: "Verified",
    })
  ),
  gaps: gaps.map(
    ([problem, description, evidenceType, targetPhases, risk, priority]) => ({
      problems: problem,
      description,
      evidenceType,
      targetPhases,
      risk,
      priority,
      status: "Mapped",
    })
  ),
}

// Without its drawing, whose files are the project's own.
export const sampleContext: JsonObject = {
  stakeholders: stakeholders.map(
    ([stakeholder, authority, clarification, engagement, signOff]) => ({
      stakeholder,
      authority,
      clarification,
      engagement,
      consulted: "Yes",
      signOff,
      alignment: "Aligned",
    })
  ),
  boundaries: boundaries.map(
    ([category, included, excluded, constraint, source]) => ({
      category,
      included,
      excluded,
      constraint,
      source,
      locked: "Yes",
      status: "Confirmed",
    })
  ),
}
