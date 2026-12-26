// What the tables of 02A fix, from its sheet: the rows nobody adds to or takes
// away, and the columns a row is filled in by. The definitions, the checks and
// the seed read them here. Data only, so a client file can too.

export const VERIFIED = "Verified"

// The texts of the design brief, each with a verification status of its own.
export const briefTexts = [
  { key: "problemStatement", label: "Problem Statement" },
  { key: "backgroundContext", label: "Background Context" },
  { key: "currentSolutions", label: "Current Solutions" },
  { key: "gapIdentified", label: "Gap Identified" },
  { key: "primaryObjective", label: "Primary Objective" },
  { key: "secondaryObjectives", label: "Secondary Objectives" },
  { key: "successCriteria", label: "Success Criteria" },
] as const

export const statusKeyOf = <Key extends string>(text: Key) =>
  `${text}Status` as const

export const stakeholderClasses = [
  "1. Primary Operator / User",
  "2. Buyer / Sponsor",
  "3. Maintenance / Service",
  "4. Manufacturer / Fab",
  "5. Regulator / Standards",
  "6. End Consumer / Env",
] as const

export const LOCKED = "Locked"

export const boundaryRows = [
  { dimension: "Material Input/Output", operandType: "Material (M)" },
  { dimension: "Energy Input/Output", operandType: "Energy (E)" },
  { dimension: "Information Input/Output", operandType: "Information (I)" },
  { dimension: "Living Thing / Operator", operandType: "Living (L / HuS)" },
] as const

// The ten phases of a product's life, by their full names.
export const lifePhases = [
  "1. Planning & Design",
  "2. Material Sourcing",
  "3. Mfg / Fabrication",
  "4. Assembly",
  "5. Transportation",
  "6. Installation",
  "7. Operation / Use",
  "8. Maintenance / Repair",
  "9. Storage / Idle",
  "10. Disposal / Recycling",
] as const

// The columns the team types in the two tables of the life phases.
export const activityColumns = [
  { key: "activity", label: "Activity Description", type: "longText" },
  { key: "interaction", label: "System Interaction", type: "text" },
  { key: "conditions", label: "Operating Conditions", type: "text" },
  { key: "inputs", label: "Inputs", type: "text" },
  { key: "outputs", label: "Outputs", type: "text" },
  { key: "risks", label: "Risks / Issues Observed", type: "text" },
] as const

export const operatorColumns = [
  { key: "humanSystem", label: "Human System (HuS)", type: "text" },
  { key: "technicalSystem", label: "Technical System (TS)", type: "text" },
  {
    key: "activeEnvironment",
    label: "Active Environment (AEnv)",
    type: "text",
  },
  { key: "informationSystem", label: "Information System (IS)", type: "text" },
  { key: "managementSystem", label: "Management System (MgtS)", type: "text" },
  { key: "riskFocus", label: "Primary Risk Focus", type: "text" },
] as const

// F, S and W of a requirement and of a specification, as the lists name them.
export const PRIORITIES = {
  F: "Fixed (F)",
  S: "Strong (S)",
  W: "Wish (W)",
} as const

export const DRAFT = "Draft"

export const systemElements = [
  "Material Input",
  "Energy Input",
  "Information Input",
  "Living Input",
  "Material Output",
  "Energy Output",
  "Information Output",
  "Living Output",
  "Operator (HuS)",
  "Operator (TS)",
  "Operator (AEnv)",
  "Operator (IS)",
  "Operator (MgtS)",
  "Process (TrfP)",
] as const

export const ederProperties = [
  "Pr1 Function",
  "Pr2 Func-Determ",
  "Pr3 Operational",
  "Pr4 Ergonomic",
  "Pr5 Safety/Reg",
  "Pr6 Mfg/Assy",
  "Pr7 Economic",
  "Pr8/9 EOL & Eco",
] as const

// How a target is met. What each one means is in docs/ACADEMY_STUDIOS/_.md.
export const AT_LEAST = "At least"

export const AT_MOST = "At most"

export const EXACTLY = "Exactly"

export const BETWEEN = "Between"

export const IS = "Is"

export const comparisons = [AT_LEAST, AT_MOST, EXACTLY, BETWEEN, IS] as const

// The cells a target is stored in, each used only by some comparisons.
export const targetCells: Record<
  "target" | "upTo" | "targetText",
  { column: string; is: string[] }
> = {
  target: {
    column: "comparison",
    is: [AT_LEAST, AT_MOST, EXACTLY, BETWEEN],
  },
  upTo: { column: "comparison", is: [BETWEEN] },
  targetText: { column: "comparison", is: [IS] },
}

export const COMPLETE = "Complete"

export const GAP = "TBD or gap"

// When a specification is complete: every cell its comparison needs is filled in,
// and none says TBD or the like. The sheet's formula leaves out F/S/W and the
// verification method, but its written rule asks for them.
export const completeRule = {
  rowFilled: [
    "property",
    "parameter",
    "priority",
    "comparison",
    "target",
    "upTo",
    "targetText",
    "unit",
    "method",
    "sources",
  ],
  noStandIns: true as const,
  says: COMPLETE,
  otherwise: GAP,
}

export const OPEN = "Open"

export const CLOSED = "Closed"

export const DONE = "Done"

// P2.8 is the supervisor's own review. Their approval of the phase is what
// approves the plan, so nobody sets its status.
export const ON_APPROVAL = "On approval"

export const planSteps = [
  { step: "P2.1", process: "TrfP & TS Analysis", approver: "PL" },
  { step: "P2.2", process: "Strategy Selection", approver: "PL" },
  { step: "P2.3", process: "Difficulty Assessment", approver: "SUP" },
  { step: "P2.4", process: "Task Allocation", approver: "SUP" },
  { step: "P2.5", process: "Time-Based Planning", approver: "SUP" },
  { step: "P2.6", process: "Cost & BOM Target", approver: "SUP" },
  { step: "P2.7", process: "Extended Goals", approver: "SUP" },
  {
    step: "P2.8",
    process: "Overall Plan Review",
    approver: "SUP",
    owner: "SUP",
    status: ON_APPROVAL,
  },
] as const

// The steps the team does itself, all but P2.8.
export const teamSteps = planSteps.filter((step) => !("status" in step))

// The five cycles, each with the phases of the route it covers.
export const cycles = [
  {
    cycle: "CATK1 (Spec & Plan)",
    scope: "P1: Brief, 10 Life Phases, Reqs & Master Spec",
    exitGate: "AG-1 (Spec Freeze)",
    phases: [1],
  },
  {
    cycle: "CATK2 (Concepts)",
    scope: "P2: TrfP, FuStr, Morph Matrix, Believe & Organ Struct",
    exitGate: "AG-2 (Concept Winner)",
    phases: [2],
  },
  {
    cycle: "CATK3 (Embodiment)",
    scope: "P3: RQN, CG, Math Models (FoS >=2.0) & Prelim Layout",
    exitGate: "AG-3 (Layout Freeze)",
    phases: [3],
  },
  {
    cycle: "CATK4 (V&V & CAD)",
    scope: "P4–P5: ASME V&V 10 FEA, Master BOM & EDDMS 2D Pack",
    exitGate: "AG-4 & AG-5 (TDP)",
    phases: [4, 5],
  },
  {
    cycle: "CATK5 (Proto & Thesis)",
    scope: "P6–P7: Prototype Build, Spec-vs-Test, ECOs & Thesis",
    exitGate: "AG-6 & AG-7 (Defense)",
    phases: [6, 7],
  },
] as const
