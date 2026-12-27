import type { JsonObject } from "@/db/schema"

// The first phase of the cassava line as workbook 03A has it, tabs P1.1 and P1.2.
// The app gives the IDs, so the rows are in the order of the sheet and hold none.
// What differs from the sheet is in docs/ACADEMY_WORKBOOKS/_.md.

const rowsOf = (
  keys: readonly string[],
  rows: readonly (readonly string[])[]
): JsonObject[] =>
  rows.map((row) =>
    Object.fromEntries(row.map((cell, index) => [keys[index]!, cell]))
  )

const boundaries = [
  {
    id: "BND-01",
    parameter: "Process Start Trigger",
    detail: "Raw cassava root arrival & offloading at Reception Bay",
    verifiedBy: "PL",
    source: "Project form",
    scopeNote: "Includes weighbridge & wet-wash intake",
    status: "Confirmed",
  },
  {
    id: "BND-02",
    parameter: "Process End Boundary",
    detail: "Dewatered cassava mash bagged & staged at Flash Dryer Feed",
    verifiedBy: "DE",
    source: "Project form",
    scopeNote: "Packaging & dispatch excluded from AC-PR.P1",
    status: "Confirmed",
  },
  {
    id: "BND-03",
    parameter: "Assessment Objective",
    detail: "Establish true baseline throughput, WIP queues & NVA waste",
    verifiedBy: "DE",
    source: "Project form",
    scopeNote: "Target line capacity: 1,200 kg/hr",
    status: "Confirmed",
  },
  {
    id: "BND-04",
    parameter: "Excluded Areas",
    detail: "Effluent treatment pond & final gari roasting kilns",
    verifiedBy: "PL",
    source: "Project form",
    scopeNote: "Custom machine redesign routes to AC-PD",
    status: "Confirmed",
  },
]

export const sampleScope: JsonObject = {
  boundaries,
  stakeholders: rowsOf(
    [
      "stakeholder",
      "stages",
      "authority",
      "information",
      "channel",
      "interviewed",
      "notes",
    ],
    [
      [
        "Pilot Plant Manager",
        "All Stages (Reception–Dewatering)",
        "Final Approver",
        "Target throughput, shift schedule, downtime logs",
        "Kickoff & Sign-Off",
        "Yes",
        "Agrees the baseline. Only the supervisor approves the phase",
      ],
      [
        "Line Shift Supervisor",
        "Washing, Peeling, Grating",
        "Technical Reviewer",
        "Actual changeover times, staffing, bottlenecks",
        "Gemba Walk",
        "Yes",
        "Day & Night shifts",
      ],
      [
        "Lead Peeling & Grating Operators",
        "Manual Trimming & Grating",
        "Consulted Only",
        "Workarounds, blade jams, tuber size variations",
        "Floor Interview",
        "Yes",
        "Tacit floor reality",
      ],
      [
        "QA & Hygiene Lead",
        "Washing & Dewatering",
        "Compliance Gate",
        "Moisture specs, foreign-body checks, sanitation",
        "Floor Interview",
        "Yes",
        "Food-safety limits",
      ],
      [
        "Maintenance Technician",
        "Grater & Hydraulic Press",
        "Consulted Only",
        "Unplanned breakdown logs, belt/bearing failures",
        "Records Review",
        "Yes",
        "Verified night shift",
      ],
    ]
  ),
  sipoc: rowsOf(
    [
      "supplier",
      "input",
      "stage",
      "output",
      "customer",
      "acceptance",
      "verified",
    ],
    [
      [
        "Local Farm Aggregators",
        "Fresh cassava roots (ungraded)",
        "1. Reception, Weighing & Sorting",
        "Weighed & sorted root batch",
        "Washing Station",
        "Soil <3%, rot <2%",
        "Yes",
      ],
      [
        "Reception Bay + Borehole",
        "Sorted roots + wash water",
        "2. Drum Washing & Rinse",
        "Washed roots + muddy effluent",
        "Peeling Line",
        "Zero surface grit",
        "Yes",
      ],
      [
        "Washing Station",
        "Clean whole roots",
        "3. Mechanical/Manual Peeling & Trim",
        "Peeled roots + wet peel waste",
        "Grating Unit",
        "Peel residue <2%",
        "Yes",
      ],
      [
        "Peeling Line",
        "Peeled clean roots",
        "4. Hammer-Mill Grating",
        "Fine wet cassava mash",
        "Dewatering Press",
        "Particle <1.5 mm",
        "Yes",
      ],
      [
        "Grating Unit",
        "Wet mash in woven sacks",
        "5. Hydraulic Dewatering Press",
        "Dewatered cake (42–45% MC)",
        "Flash Dryer Feed",
        "Moisture <=45%",
        "Yes",
      ],
    ]
  ),
}

export const sampleGemba: JsonObject = {
  observations: rowsOf(
    [
      "date",
      "shift",
      "stage",
      "method",
      "finding",
      "witness",
      "evidence",
      "differs",
    ],
    [
      [
        "2026-12-10",
        "Day",
        "Reception & Sorting",
        "Direct Observation",
        "35% of roots require manual mud scraping before drum washer due to wet-season harvest.",
        "Kwame Boateng",
        "Measured/Observed",
        "Yes",
      ],
      [
        "2026-12-10",
        "Day",
        "Peeling & Trimming",
        "Operator Interview",
        "6 operators spend 22 min/batch hand-trimming residual peel missed by abrasive drum.",
        "STK-03 Lead",
        "Interview + Photo",
        "Yes",
      ],
      [
        "2026-12-11",
        "Day",
        "Grating Unit",
        "Direct Observation",
        "Hammer-mill runs empty 25% of shift waiting for wheeled tubs from trimming tables.",
        "Kwame Boateng",
        "Stopwatch Log",
        "Yes",
      ],
      [
        "2026-12-11",
        "Night",
        "Hydraulic Press",
        "Records Review",
        "Manual hydraulic jacking yields 42–51% cake moisture variance and 42 min cycle time.",
        "STK-05 Maint.",
        "Maint. Logbook",
        "Yes",
      ],
      [
        "2026-12-12",
        "Day",
        "Drum Washer",
        "Direct Observation",
        "Silty borehole water clogs spray nozzles every 4 hours; operators bypass rinse.",
        "STK-02 Sup.",
        "Photo Evidence",
        "No",
      ],
    ]
  ),
  issues: rowsOf(
    [
      "stage",
      "condition",
      "impact",
      "frequency",
      "severity",
      "rootCause",
      "routeTo",
    ],
    [
      [
        "Peeling & Trimming",
        "68% moisture, ungraded tubers",
        "Heavy manual re-trimming WIP pileup & 35% flesh/peel loss",
        "Continuous",
        "High",
        "Fixed-drum abrasive gap",
        "P2 Capacity/OEE",
      ],
      [
        "Grating Unit",
        "15 kW motor, manual tub feed",
        "Starvation idle time between trimming and grating",
        "Daily",
        "High",
        "Batch tub transfer delay",
        "P6 Layout & Sim",
      ],
      [
        "Hydraulic Press",
        "2-operator manual jacking",
        "Long press cycle (42 min) & inconsistent cake moisture",
        "Continuous",
        "High",
        "Manual jack pressure drop",
        "P6 Layout & Sim",
      ],
      [
        "Drum Washer",
        "Borehole 2.5 bar, silty water",
        "Spray nozzle clogging every 4 hours",
        "Daily",
        "Medium",
        "Missing inline Y-strainer",
        "Quick-Win Fix",
      ],
      [
        "All Line",
        "Grid power + 60 kVA diesel",
        "20–30 min changeover delay during power switchover",
        "Weekly",
        "Medium",
        "No auto transfer switch",
        "P6 Layout & Sim",
      ],
    ]
  ),
}
