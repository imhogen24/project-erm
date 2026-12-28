import { createFakeTransport } from "@imhogen/engine/email"
import { rolesOn } from "@imhogen/engine/permissions"
import { and, eq } from "drizzle-orm"

import type { Database } from "@/db"
import { phaseReleases, phaseSubmissions } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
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
import { approvePhase } from "@/server/phases/decide-phase"
import { readPhase } from "@/server/phases/read-phase"
import { phasesOf } from "@/server/phases/read-phases"
import { signPhase, tickRelease } from "@/server/phases/sign-phase"
import { submitPhase } from "@/server/phases/submit-phase"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

import { sampleChoiceSettled } from "@/samples/concept-choice"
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
import { startScreens } from "../seed-reviews"
import { fillScreens } from "../seed-screens"
import { sampleMeshParity } from "../seed-mesh-parity"
import { sampleCharter, sampleResults } from "../seed-simulation"
import {
  sampleProject,
  workingDaysBefore,
  type IdOf,
} from "../seed-supervisors"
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

type Handed = {
  workbook: Workbook
  roles: SigningRole[]
  records: Records
  // Working days before the seed.
  submitted: number
  approved: number
}

const conceptSigners: SigningRole[] = ["PL", "DE", "AN"]

const FIRST = { submitted: 15, approved: 13 } as const

const handed: Handed[] = [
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

// Hands in the second and the third phase and has them approved, as the app does it,
// then fills in the fourth. Each step runs only on what the one before it left, so a
// seed that stopped halfway goes on, and what somebody changed by hand stays.
async function reachSimulation(database: Database, idOf: IdOf): Promise<void> {
  const project = await sampleProject(database, requestId)

  if (project?.status !== "active" || project.serviceTrack !== "AC-PD") {
    return
  }

  const projectId = project.id
  const today = new Date()

  // Seeding never sends a real email.
  const as = async ({ email }: SeedPerson) => ({
    database,
    actor: await idOf(email),
    transport: createFakeTransport(),
  })

  const team = await as(esiBoadu)
  const lecturer = await as(mensahBonsu)
  const held = await rolesOn(database, team.actor, projectId)

  if (
    !handed.every(({ roles }) => roles.every((role) => held.includes(role))) ||
    !(await isConfirmedSupervisor(database, {
      projectId,
      personId: lecturer.actor,
    }))
  ) {
    return
  }

  const stateOf = async (workbook: Workbook) =>
    (await phasesOf(database, projectId)).find(
      (phase) => phase.workbook === workbook
    )?.state

  const submissionsOf = (workbook: Workbook) =>
    database
      .select({ id: phaseSubmissions.id })
      .from(phaseSubmissions)
      .where(
        and(
          eq(phaseSubmissions.projectId, projectId),
          eq(phaseSubmissions.workbook, workbook)
        )
      )

  // Answers whether the phase is approved.
  async function hand({
    workbook,
    roles,
    records,
    submitted,
    approved,
  }: Handed): Promise<boolean> {
    const at = { projectId, workbook }
    const now = workingDaysBefore(submitted, today)

    if (
      (await stateOf(workbook)) === "open" &&
      (await submissionsOf(workbook)).length === 0
    ) {
      await fillScreens(database, { projectId, requestId, records }, idOf)
      await startScreens(database, at, submitted, today)

      const view = () => readPhase({ ctx: team, input: at, now })

      for (const { id: item, isChecked } of (await view()).releases) {
        if (!isChecked) {
          await tickRelease({
            ctx: team,
            input: { ...at, item, isChecked: true },
            now,
          })
        }
      }

      // Somebody changed an answer or a limit by hand.
      if (!(await view()).isComplete) {
        return false
      }

      for (const role of roles) {
        const { version, signOffs } = await view()

        if (signOffs.some(({ key, date }) => key === role && !date)) {
          await signPhase({
            ctx: team,
            input: { ...at, role, version, comment: "" },
            now,
          })
        }
      }

      await submitPhase({ ctx: team, input: at, now })
    }

    const { waitingId } = await readPhase({ ctx: lecturer, input: at })

    // Only the submission the seed made. A later one is somebody's own.
    if (waitingId && (await submissionsOf(workbook)).length === 1) {
      await approvePhase({
        ctx: lecturer,
        input: { ...at, submissionId: waitingId },
        now: workingDaysBefore(approved, today),
      })
    }

    return (await stateOf(workbook)) === "approved"
  }

  for (const phase of handed) {
    if ((await stateOf(phase.workbook)) === undefined || !(await hand(phase))) {
      return
    }
  }

  await fillScreens(
    database,
    { projectId, requestId, records: simulation },
    idOf
  )

  // Tick REL-01, REL-02, REL-03 and REL-05 once when P4 has no release answers yet,
  // leaving REL-04 on No and nobody signed. Seeding twice changes nothing.
  if ((await stateOf("02D")) === "open") {
    const existing = await database
      .select({ item: phaseReleases.item })
      .from(phaseReleases)
      .where(
        and(
          eq(phaseReleases.projectId, projectId),
          eq(phaseReleases.workbook, "02D")
        )
      )

    if (existing.length === 0) {
      const now = workingDaysBefore(1, today)

      for (const item of checkedReleases) {
        await tickRelease({
          ctx: team,
          input: { projectId, workbook: "02D", item, isChecked: true },
          now,
        })
      }
    }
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
        'Simulation in the menu holds Checks and sign-off, V&V Charter & BCs, Mesh & Parity and FEA Results & Opt. 6 materials with Allowable 145, 107.5, 107.5, 117.5, 275 and 22.5, Materials locked "6 of 6", Lowest yield "45 MPa" and Lowest target factor 2. 6 load cases with De-featured and BCs locked "6 of 6", and None under Loads in no case. A yield of 300 on VVM-01 shows 150 at once, a Poisson of 0.5 says "Enter a number above 0 and below 0.5." and a target factor of 1.5 "Enter 2.0 or more." A material just typed in a new row is in the Material list of every load case at once. Renaming VVM-03 changes no pick, and removing it says "VVM-03 is not one of the options" on SIM-03 and SIM-05. As supervisor.cl3@university.example there is nothing to type in, and a row takes a comment. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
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
        'P4 Simulation, Open. G-4.1 Passed ("6 of 6"), G-4.2 Passed ("6 of 6"), G-4.3 Passed ("5 of 5, largest delta 2.783%"), G-4.4 Passed ("5 of 5, largest variance 2.931%"), G-4.5 Passed ("6 of 6, lowest FoS 2.897"), and G-4.6 Failed ("2 of 3", "Not closed: OPT-03."). Release list REL-01 to REL-05 with REL-04 on No and the rest on Yes; nobody signed. Closing OPT-03, setting REL-04 to Yes, signing as PL, DE and AN lets Submit for review work, and approving as supervisor.cl3@university.example locks P4 and opens P5. A Mesh change limit of 2 fails G-4.3 while open; 0 and 25 are refused. Reset the database afterwards.',
    },
  ],
}
