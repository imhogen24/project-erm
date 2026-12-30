import type { Database } from "@/db"
import type { SigningRole } from "@/lib/phase-signers"
import {
  CAD_CLASH_DFMA,
  CONSTR_REQS,
  DEFINITIVE_SPEC,
  FEA_RESULTS,
  MATH_GROUPS,
  MESH_PARITY,
  PRELIM_LAYOUT,
  VV_CHARTER,
} from "@/lib/tool-id"

import { sampleChoiceSettled } from "@/samples/concept-choice"
import { handInPhases, type HandedPhase } from "../hand-in-phases"
import {
  atKnust,
  firstPhase,
  limitsSetBy,
  mensahBonsu,
  secondPhase,
  type SeedPerson,
} from "../seed-data"
import { sampleConstrReqs, sampleMathGroups } from "../seed-layout"
import {
  sampleCadDfmaSettled,
  sampleDefinitiveSpecSettled,
  samplePrelimLayout,
} from "../seed-layout-rest"
import { fillScreens } from "../seed-screens"
import { sampleMeshParity } from "../seed-mesh-parity"
import { sampleCharter, sampleResults } from "../seed-simulation"
import type { IdOf } from "../seed-supervisors"
import type { Sample } from "./sample"

// A project in its fourth phase, whose two screens are filled in from the sheet 02D. Its
// first three phases hold the answers of IGA-2026-397, with what fails there corrected,
// and are approved.

const requestId = "IGA-2026-421"

const esiBoadu: SeedPerson = {
  name: "Esi Boadu",
  email: "simulation.lead@university.example",
  details: atKnust("student", "+233 24 321 8765"),
}

const by = esiBoadu

type Records = Parameters<typeof fillScreens>[1]["records"]

const conceptSigners: SigningRole[] = ["PL", "DE", "AN"]

const FIRST = { submitted: 15, approved: 13 } as const

const handed: HandedPhase[] = [
  {
    workbook: "02B",
    roles: conceptSigners,
    // Filled in as `nextScreens`.
    records: [],
    submitted: 10,
    approved: 8,
  },
  {
    workbook: "02C",
    roles: ["DE", "AN", "CA"],
    records: [
      { by, toolId: CONSTR_REQS, values: sampleConstrReqs },
      { by, toolId: MATH_GROUPS, values: sampleMathGroups },
      {
        by,
        toolId: PRELIM_LAYOUT,
        values: samplePrelimLayout,
        drawings: [{ field: "layoutSketch", picture: "prelim-layout" }],
      },
      {
        by,
        toolId: DEFINITIVE_SPEC,
        values: sampleDefinitiveSpecSettled,
        drawings: [{ field: "definitiveLayout", picture: "definitive-fits" }],
      },
      { by, toolId: CAD_CLASH_DFMA, values: sampleCadDfmaSettled },
    ],
    submitted: 5,
    approved: 3,
  },
]

const simulation: Records = [
  { by, toolId: VV_CHARTER, values: sampleCharter },
  {
    by,
    toolId: MESH_PARITY,
    values: sampleMeshParity,
    drawings: [{ field: "meshCanvas", picture: "mesh-density" }],
  },
  {
    by,
    toolId: FEA_RESULTS,
    values: sampleResults,
    drawings: [{ field: "contourPlots", picture: "fea-contours" }],
  },
]

const checkedReleases = ["REL-01", "REL-02", "REL-03", "REL-05"] as const

// Hands in the second and the third phase and has them approved, then fills in the
// fourth, with REL-04 left on Not checked and nobody signed.
async function reachSimulation(database: Database, idOf: IdOf): Promise<void> {
  const reached = await handInPhases(database, idOf, {
    requestId,
    serviceTrack: "AC-PD",
    leader: esiBoadu,
    supervisor: mensahBonsu,
    phases: handed,
  })

  if (reached) {
    const { projectId, tickOnce } = reached

    await fillScreens(
      database,
      { projectId, requestId, records: simulation },
      idOf
    )
    await tickOnce("02D", checkedReleases)
  }
}

const screenPath = (toolId: string) =>
  `/projects/<the id of ${requestId}, from its tile>/tools/${toolId}`

export const simulationSample: Sample = {
  people: [esiBoadu],
  workspaces: [
    {
      name: "Peeler Simulation Team 2026",
      plan: "academy_free",
      owner: esiBoadu,
      members: [],
    },
  ],
  project: {
    requestId,
    name: "Cassava Peeler with Welded Guard",
    serviceTrack: "AC-PD",
    workspace: "Peeler Simulation Team 2026",
    team: [{ person: esiBoadu, role: "PL" }],
    leaderAlso: ["DE", "AN", "CA", "TE"],
    details: {
      problemStatement:
        "The thin guard of a small cassava peeler shakes when the drum turns, and its screws work loose. Design a peeler with a welded guard that is stiff enough not to vibrate with the drum or the motor.",
      academicLevel: "final_year_capstone",
      defenceDate: "2027-04-26",
      durationWeeks: 16,
      output: "machine",
    },
    teamKind: "university_course",
    group: "knustMechanical",
    supervisor: {
      name: mensahBonsu.name,
      email: mensahBonsu.email,
      phone: "+233 50 123 4567",
      title: "Senior Lecturer (Course PM)",
    },
    supervisorAccepted: mensahBonsu,
    proposedFrom: "2027-01-04",
    isAgreed: true,
    calendarDaysAgo: 17,
    askedDaysAgo: 18,
  },
  screens: [{ requestId, records: firstPhase(esiBoadu, esiBoadu) }],
  reviews: [
    {
      requestId,
      limits: limitsSetBy(mensahBonsu),
      releasedBy: esiBoadu,
      submitted: {
        signatures: conceptSigners.map((role) => ({ by: esiBoadu, role })),
        by: esiBoadu,
        daysAgo: FIRST.submitted,
      },
      approved: { by: mensahBonsu, daysAgo: FIRST.approved },
    },
  ],
  nextScreens: [
    { requestId, records: secondPhase(esiBoadu, sampleChoiceSettled) },
  ],
  more: reachSimulation,
  previews: [
    {
      screen: "V&V Charter & BCs (RDP-421)",
      loginAs: esiBoadu.email,
      path: screenPath(VV_CHARTER),
      expect:
        'Simulation at the left holds Checks and sign-off, V&V Charter & BCs, Mesh & Parity and FEA Results & Opt. 6 materials with Allowable 145, 107.5, 107.5, 117.5, 275 and 22.5, Materials locked "6 of 6", Lowest yield "45 MPa" and Lowest target factor 2. 6 load cases with De-featured and BCs locked "6 of 6", and None under Loads in no case. A yield of 300 on VVM-01 shows 150 at once, a Poisson of 0.5 says "Enter a number above 0 and below 0.5." and a target factor of 1.5 "Enter 2.0 or more." A material just typed in a new row is in the Material list of every load case at once. Renaming VVM-03 changes no pick, and removing it says "VVM-03 is not one of the options" on SIM-03 and SIM-05. As supervisor.cl3@university.example there is nothing to type in, and a row takes a comment. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
    },
    {
      screen: "Mesh & Parity (RDP-422)",
      loginAs: esiBoadu.email,
      path: screenPath(MESH_PARITY),
      expect:
        'P4.2 Mesh & Parity: 5 mesh rows (MSH-01 to MSH-05) for SIM-01 to SIM-05, all Pass, SIM-06 under Cases with no mesh study, Meshes converged "5 of 5", Largest delta "2.783%", Limit "Below 5%". 5 parity rows (PAR-01 to PAR-05) for MM-3, MM-6, MM-4, MM-2 and MM-7 with read-only Unit and Hand Result, all Pass, Parity passed "5 of 5", Largest variance "2.931%", Limit "At most 5%". Then the Mesh density and boundary conditions drawing. Medium stress of 42 on MSH-01 shows 6.874% and Refine mesh at once, and FEA result of 6.4 on PAR-01 shows 6.595% and Investigate. Picking SIM-01 twice flags both rows. As supervisor.cl3@university.example there is nothing to type in; on Limits, Mesh change limit says Below and Hand calculation difference limit says At most, both listing P4 Simulation. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
    },
    {
      screen: "FEA Results & Opt (RDP-421)",
      loginAs: esiBoadu.email,
      path: screenPath(FEA_RESULTS),
      expect:
        'One row for each load case, all Pass, with no Add row, Cases passed "6 of 6", Lowest FoS 2.897, Largest deflection "0.42 mm" and Lowest first mode "46.5 Hz". 3 hotspots, OPT-03 on Re-Run Pending, Closed "2 of 3" and Still open 1, then the drawing, which opens again with Edit. A first mode of 24.2 on SIM-05 shows Fail and a red row at once, and on SIM-03 still Pass. Closed — Pass on OPT-03 while SIM-05 fails says "SIM-05 does not pass yet." A load case added on P4.1 is a new row here after a reload, and one removed there is gone. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "The checks of the fourth phase (RDP-421 / RDP-422)",
      loginAs: esiBoadu.email,
      path: `/projects/<the id of ${requestId}>/phases/02D`,
      expect:
        'P4 Simulation, Open. G-4.1 Passed ("6 of 6"), G-4.2 Passed ("6 of 6"), G-4.3 Passed ("5 of 5, largest delta 2.783%"), G-4.4 Passed ("5 of 5, largest variance 2.931%"), G-4.5 Passed ("6 of 6, lowest FoS 2.897"), and G-4.6 Failed ("2 of 3", "Not closed: OPT-03."). Release list REL-01 to REL-05 with REL-04 on Not checked and the rest on Checked; nobody signed. Closing OPT-03, setting REL-04 to Checked, signing as PL, DE and AN lets Submit for review work, and approving as supervisor.cl3@university.example locks P4 and opens P5. A Mesh change limit of 2 fails G-4.3 while open; 0 and 25 are refused. Reset the database afterwards.',
    },
  ],
}
