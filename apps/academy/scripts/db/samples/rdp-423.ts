import { createFakeTransport } from "@imhogen/engine/email"
import { rolesOn } from "@imhogen/engine/permissions"
import { and, eq } from "drizzle-orm"

import type { Database } from "@/db"
import { phaseReleases, phaseSubmissions, type JsonObject } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import type { SigningRole } from "@/lib/phase-signers"
import {
  ASSY_TREE,
  CAD_CLASH_DFMA,
  CONSTR_REQS,
  DEFINITIVE_SPEC,
  EDDMS_QA,
  FEA_RESULTS,
  MASTER_BOM,
  MATH_GROUPS,
  MESH_PARITY,
  PRELIM_LAYOUT,
  VV_CHARTER,
} from "@/lib/tool-id"
import { sampleChoiceSettled } from "@/samples/concept-choice"
import { sampleDrawingQa } from "@/samples/drawings"
import { sampleAssyTree, sampleMasterBom } from "@/samples/parts"
import { approvePhase } from "@/server/phases/decide-phase"
import { readPhase } from "@/server/phases/read-phase"
import { phasesOf } from "@/server/phases/read-phases"
import { signPhase, tickRelease } from "@/server/phases/sign-phase"
import { submitPhase } from "@/server/phases/submit-phase"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"
import { CLOSED } from "@/workbooks/02D/lists"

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
import { sampleMeshParity } from "../seed-mesh-parity"
import { startScreens } from "../seed-reviews"
import { fillScreens } from "../seed-screens"
import { sampleCharter, sampleResults } from "../seed-simulation"
import {
  sampleProject,
  workingDaysBefore,
  type IdOf,
} from "../seed-supervisors"
import type { Sample } from "./sample"

// A project in its fifth phase (Parts list and drawings), whose first four phases
// hold the answers of Cassava Peeler with Welded Guard with P4 settled and approved
// through the app's own steps, and whose P6.1 Master BOM, P6.2 Assy Tree (L0-L4) and
// P6.3 EDDMS 7-Gate & QA are filled in from the sheet 02E. One drawing, one redline
// and two release rows are still open, and nobody signed.

const requestId = "IGA-2026-423"

const efuaAnsah: SeedPerson = {
  name: "Efua Ansah",
  email: "parts.lead@university.example",
  details: atKnust("student", "+233 24 412 5678"),
}

const by = efuaAnsah

type Records = Parameters<typeof fillScreens>[1]["records"]

type Handed = {
  workbook: Workbook
  roles: SigningRole[]
  records: Records
  submitted: number
  approved: number
}

const settledResults: JsonObject = {
  ...sampleResults,
  hotspots: (Array.isArray(sampleResults.hotspots)
    ? sampleResults.hotspots
    : []
  ).map((row) =>
    row instanceof Object && !Array.isArray(row)
      ? { ...row, status: CLOSED }
      : row
  ),
}

const conceptSigners: SigningRole[] = ["PL", "DE", "AN"]

const FIRST = { submitted: 20, approved: 18 } as const

const handed: Handed[] = [
  {
    workbook: "02B",
    roles: conceptSigners,
    // Filled in as `nextScreens`.
    records: [],
    submitted: 15,
    approved: 13,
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
    submitted: 10,
    approved: 8,
  },
  {
    workbook: "02D",
    roles: ["PL", "DE", "AN"],
    records: [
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
        values: settledResults,
        drawings: [{ field: "contourPlots", picture: "fea-contours" }],
      },
    ],
    submitted: 5,
    approved: 3,
  },
]

const partsPhase: Records = [
  { by, toolId: MASTER_BOM, values: sampleMasterBom },
  {
    by,
    toolId: ASSY_TREE,
    values: sampleAssyTree,
    drawings: [{ field: "explodedView", picture: "exploded-assembly" }],
  },
  {
    by,
    toolId: EDDMS_QA,
    values: sampleDrawingQa,
    drawings: [{ field: "generalAssembly", picture: "general-assembly" }],
  },
]

// The papers the team has checked and issued. REL-01 and REL-03 wait for the guard.
const checkedReleases = ["REL-02", "REL-04", "REL-05"] as const

// Hands in phases 2, 3 and 4 and has them approved through the app's own steps,
// then fills in the three screens of the fifth and ticks its release list. Safe to run
// again.
async function reachPartsList(database: Database, idOf: IdOf): Promise<void> {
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

  const team = await as(efuaAnsah)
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
    { projectId, requestId, records: partsPhase },
    idOf
  )

  if ((await stateOf("02E")) !== "open") {
    return
  }

  const ticked = await database
    .select({ item: phaseReleases.item })
    .from(phaseReleases)
    .where(
      and(
        eq(phaseReleases.projectId, projectId),
        eq(phaseReleases.workbook, "02E")
      )
    )

  if (ticked.length === 0) {
    for (const item of checkedReleases) {
      await tickRelease({
        ctx: team,
        input: { projectId, workbook: "02E", item, isChecked: true },
      })
    }
  }
}

const screenPath = (toolId: string) =>
  `/projects/<the id of ${requestId}, from its tile>/tools/${toolId}`

export const partsListSample: Sample = {
  people: [efuaAnsah],
  workspaces: [
    {
      name: "Peeler Drawings Team 2026",
      plan: "academy_free",
      owner: efuaAnsah,
      members: [],
    },
  ],
  project: {
    requestId,
    name: "Cassava Peeler Ready for the Workshop",
    serviceTrack: "AC-PD",
    workspace: "Peeler Drawings Team 2026",
    team: [{ person: efuaAnsah, role: "PL" }],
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
    calendarDaysAgo: 22,
    askedDaysAgo: 23,
  },
  screens: [{ requestId, records: firstPhase(efuaAnsah, efuaAnsah) }],
  reviews: [
    {
      requestId,
      limits: limitsSetBy(mensahBonsu),
      releasedBy: efuaAnsah,
      submitted: {
        signatures: conceptSigners.map((role) => ({ by: efuaAnsah, role })),
        by: efuaAnsah,
        daysAgo: FIRST.submitted,
      },
      approved: { by: mensahBonsu, daysAgo: FIRST.approved },
    },
  ],
  nextScreens: [
    { requestId, records: secondPhase(efuaAnsah, sampleChoiceSettled) },
  ],
  more: reachPartsList,
  previews: [
    {
      screen: "Master BOM (RDP-423)",
      loginAs: efuaAnsah.email,
      path: screenPath(MASTER_BOM),
      expect:
        'Parts list and drawings in the menu holds Checks and sign-off, Master BOM, Assy Tree (L0-L4) and EDDMS 7-Gate & QA. 18 parts (BOM-01 to BOM-18) with Totals: Parts 18, Made 11, Bought 7, Pieces 24, Total mass 57.6 kg, Maximum dry mass 65 kg, Mass left "7.4 kg left", Cost of made parts GHS 2,445, Cost of bought parts GHS 1,680, Total cost GHS 4,125, Budget cap GHS 4,200, Left in the budget "GHS 75 left". Simulation changes in the parts list holds OPT-01 (BOM-04), OPT-02 (BOM-10) and OPT-03 (BOM-12), all Yes, CAD Modification read-only, None under Hotspots not in this table, and Changes in the parts list "3 of 3". Changing the motor unit cost to 840 shows "GHS 5 over" in red at once; 835 shows "0 left". A Qty of 1.5 shows "Enter a whole number.", a unit mass of 0 "Enter a number above 0.", and a duplicate Part No. marks both rows. A PDF can be uploaded on Quote or Data Sheet and opened again. Removing OPT-02 lists it under Hotspots not in this table. As supervisor.cl3@university.example there is nothing to type in. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
    },
    {
      screen: "Assy Tree (L0-L4) (RDP-423)",
      loginAs: efuaAnsah.email,
      path: screenPath(ASSY_TREE),
      expect:
        '15 nodes (ND-01 to ND-15) with worked-out Level (L0 to L2), None under Parts in no node, Totals: Nodes 15, Matching "15 of 15", Locked "15 of 15", Parts in the tree "18 of 18", the indented Product structure outline with one line per node, and the Exploded assembly view drawing. Setting ND-03\'s parent to ND-04 keeps it on L2 and moves it under SUB-PLR-200 in the outline; setting ND-02\'s parent to ND-03 shows "This node is under itself." on both. Taking BOM-13 out of ND-13 lists it under Parts in no node. Export PDF keeps the outline\'s line breaks. As supervisor.cl3@university.example there is nothing to type in and the outline keeps its line breaks. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "EDDMS 7-Gate & QA (RDP-424)",
      loginAs: efuaAnsah.email,
      path: screenPath(EDDMS_QA),
      expect:
        '8 drawings (DWG-01 to DWG-08) with Sheets ready "7 of 8", Share ready "87.5%" and Done per gate "1. Rep 8 of 8, 2. Pres 8 of 8, 3. Sht Metal 8 of 8, 4. Place 8 of 8, 5. BOM 8 of 8, 6. Dims 7 of 8, 7. Notes 7 of 8". Then 6 checks (QA-01 to QA-06) with None under Sheets in no check, Passed "5 of 6" and Open fixes "1", and the drawing General assembly and critical details. Setting 6. Dims of DWG-07 to Done shows "6 of 7" at once; 7. Notes to N/A shows "7 of 7", Ready for QA and Sheets ready "8 of 8". N/A on all seven gates of a drawing keeps it In Progress, with "At least one gate applies to every drawing." under 1. Rep. In a new check Result Fail sets Redline Status to Pending Fix and Pass to Closed; Closed on a failed check says "A failed check stays on Pending Fix until it passes." A new title of DWG-07 shows on hover of the pick in QA-05; removing DWG-07 marks that pick. A PDF can be added to a drawing and opened again. As supervisor.cl3@university.example there is nothing to type in, and each drawing and check takes comments. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
    },
    {
      screen: "The checks of the fifth phase (RDP-423, RDP-424)",
      loginAs: efuaAnsah.email,
      path: `/projects/<the id of ${requestId}>/phases/02E`,
      expect:
        'P5 Parts list and drawings, Open. G-5.1 Passed ("18 parts, 11 made, 7 bought"), G-5.2 Passed ("GHS 4,125", "75 below the cap"), G-5.3 Passed ("57.6 kg", "7.4 below the limit"), G-5.4 Passed ("3 of 3"), G-5.5 Passed ("15 of 15 nodes, 18 of 18 parts"), G-5.6 Failed ("7 of 8", "Not ready: DWG-07.") and G-5.7 Failed ("5 of 6, 1 open", "Not closed: QA-05."). The release list has five rows, REL-01 and REL-03 on No, and nobody signed. With DWG-07 finished, QA-05 on Pass and Closed and those two on Yes, Efua signs as PL, DE and CA and Submit for review works; as supervisor.cl3@university.example Approve locks the phase and opens the sixth. As supervisor.cl3@university.example, setting Budget cap to 4,000 fails G-5.2 with "The parts cost GHS 4,125, GHS 125 over the budget cap."; setting it back to 4,200 passes again. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
  ],
}
