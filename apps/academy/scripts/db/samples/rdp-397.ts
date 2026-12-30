import { createFakeTransport } from "@imhogen/engine/email"
import { rolesOn } from "@imhogen/engine/permissions"
import { and, eq } from "drizzle-orm"

import type { Database } from "@/db"
import { phaseReleases, phaseSubmissions, projectPhases } from "@/db/schema"
import type { SigningRole } from "@/lib/phase-signers"
import {
  CAD_CLASH_DFMA,
  CONSTR_REQS,
  DEFINITIVE_SPEC,
  MATH_GROUPS,
  PRELIM_LAYOUT,
} from "@/lib/tool-id"
import { approvePhase } from "@/server/phases/decide-phase"
import { readPhase } from "@/server/phases/read-phase"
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
  sampleCadDfma,
  sampleDefinitiveSpec,
  samplePrelimLayout,
} from "../seed-layout-rest"
import { startScreens } from "../seed-reviews"
import { fillScreens } from "../seed-screens"
import {
  sampleProject,
  workingDaysBefore,
  type IdOf,
} from "../seed-supervisors"
import type { Sample } from "./sample"

// A project in its third phase, whose two screens are filled in from the sheet 02C. Its
// first two phases are those of IGA-2026-010, with every risk settled, and approved.

const requestId = "IGA-2026-397"

const CONCEPTS = "02B"

const signers: SigningRole[] = ["PL", "DE", "AN"]

// Working days before the seed.
const DAYS_AGO = {
  firstSubmitted: 9,
  firstApproved: 7,
  submitted: 5,
  approved: 3,
} as const

const kwabena: SeedPerson = {
  name: "Kwabena Ofori",
  email: "layout.lead@university.example",
  details: atKnust("student", "+233 20 876 5432"),
}

const LAYOUT = "02C"

const layoutScreens = [
  { by: kwabena, toolId: CONSTR_REQS, values: sampleConstrReqs },
  { by: kwabena, toolId: MATH_GROUPS, values: sampleMathGroups },
  {
    by: kwabena,
    toolId: PRELIM_LAYOUT,
    values: samplePrelimLayout,
    drawings: [{ field: "layoutSketch", picture: "prelim-layout" }],
  },
  {
    by: kwabena,
    toolId: DEFINITIVE_SPEC,
    values: sampleDefinitiveSpec,
    drawings: [{ field: "definitiveLayout", picture: "definitive-fits" }],
  },
  { by: kwabena, toolId: CAD_CLASH_DFMA, values: sampleCadDfma },
]

// REL-01, REL-02 and REL-04 are Checked; REL-03 is Not checked, as in the sheet.
const layoutReleases = ["REL-01", "REL-02", "REL-04"] as const

// Hands in the second phase and has it approved, as the app does it, then fills in the
// third. Each step runs only on what the one before it left, so what somebody changed by
// hand stays as it is.
async function reachLayout(database: Database, idOf: IdOf): Promise<void> {
  const project = await sampleProject(database, requestId)

  if (!project || project.status !== "active") {
    return
  }

  const projectId = project.id
  const at = { projectId, workbook: CONCEPTS } as const
  const today = new Date()

  // Seeding never sends a real email.
  const as = async ({ email }: SeedPerson) => ({
    database,
    actor: await idOf(email),
    transport: createFakeTransport(),
  })

  const team = await as(kwabena)
  const lecturer = await as(mensahBonsu)
  const held = await rolesOn(database, team.actor, projectId)

  const isTeamAsSeeded =
    signers.every((role) => held.includes(role)) &&
    (await isConfirmedSupervisor(database, {
      projectId,
      personId: lecturer.actor,
    }))

  const view = () => readPhase({ ctx: team, input: at })

  const [phase] = await database
    .select({ state: projectPhases.state })
    .from(projectPhases)
    .where(
      and(
        eq(projectPhases.projectId, projectId),
        eq(projectPhases.workbook, CONCEPTS)
      )
    )

  const submissions = await database
    .select({ decision: phaseSubmissions.decision })
    .from(phaseSubmissions)
    .where(
      and(
        eq(phaseSubmissions.projectId, projectId),
        eq(phaseSubmissions.workbook, CONCEPTS)
      )
    )

  if (isTeamAsSeeded && phase?.state === "open" && submissions.length === 0) {
    const now = workingDaysBefore(DAYS_AGO.submitted, today)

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
      return
    }

    for (const role of signers) {
      const { version, signOffs } = await view()

      if (signOffs.some(({ key, date }) => key === role && !date)) {
        await signPhase({
          ctx: team,
          input: { ...at, role, version, comment: "" },
          now,
        })
      }
    }

    await startScreens(database, at, DAYS_AGO.submitted, today)
    await submitPhase({ ctx: team, input: at, now })
  }

  const { waitingId } = await view()

  if (
    isTeamAsSeeded &&
    waitingId &&
    submissions.every(({ decision }) => decision === null)
  ) {
    await approvePhase({
      ctx: lecturer,
      input: { ...at, submissionId: waitingId },
      now: workingDaysBefore(DAYS_AGO.approved, today),
    })
  }

  await fillScreens(
    database,
    { projectId, requestId, records: layoutScreens },
    idOf
  )

  // Tick REL-01, REL-02 and REL-04 once, before anyone has ticked the release list.
  const existingReleases = await database
    .select({ item: phaseReleases.item })
    .from(phaseReleases)
    .where(
      and(
        eq(phaseReleases.projectId, projectId),
        eq(phaseReleases.workbook, LAYOUT)
      )
    )

  const [layoutPhase] = await database
    .select({ state: projectPhases.state })
    .from(projectPhases)
    .where(
      and(
        eq(projectPhases.projectId, projectId),
        eq(projectPhases.workbook, LAYOUT)
      )
    )

  if (
    isTeamAsSeeded &&
    layoutPhase?.state === "open" &&
    existingReleases.length === 0
  ) {
    const now = workingDaysBefore(DAYS_AGO.approved, today)

    for (const item of layoutReleases) {
      await tickRelease({
        ctx: team,
        input: { projectId, workbook: LAYOUT, item, isChecked: true },
        now,
      })
    }
  }
}

export const layoutSample: Sample = {
  people: [kwabena],
  workspaces: [
    {
      name: "Peeler Layout Team 2026",
      plan: "academy_free",
      owner: kwabena,
      members: [],
    },
  ],
  project: {
    requestId,
    name: "Cassava Peeler with Full Guarding",
    serviceTrack: "AC-PD",
    workspace: "Peeler Layout Team 2026",
    team: [{ person: kwabena, role: "PL" }],
    leaderAlso: ["DE", "AN", "CA"],
    details: {
      problemStatement:
        "Small processors peel and grate cassava on machines with open belts and drums, and hands and clothes get caught in them. Design a peeler and grater whose moving parts are all behind a cover that stops the drum when it is opened.",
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
    calendarDaysAgo: 11,
    askedDaysAgo: 12,
  },
  screens: [{ requestId, records: firstPhase(kwabena, kwabena) }],
  reviews: [
    {
      requestId,
      limits: limitsSetBy(mensahBonsu),
      releasedBy: kwabena,
      submitted: {
        signatures: signers.map((role) => ({ by: kwabena, role })),
        by: kwabena,
        daysAgo: DAYS_AGO.firstSubmitted,
      },
      approved: { by: mensahBonsu, daysAgo: DAYS_AGO.firstApproved },
    },
  ],
  nextScreens: [
    { requestId, records: secondPhase(kwabena, sampleChoiceSettled) },
  ],
  more: reachLayout,
  previews: [
    {
      screen: "Constr Reqs & Loads (RDP-397)",
      loginAs: kwabena.email,
      path: `/projects/<the id of ${requestId}, from its tile>/tools/02C-P5a.1-2`,
      expect:
        'Layout and calculations in the menu holds Checks and sign-off, Constr Reqs & Loads and Math & Constr Groups. Winning concept is "C1 Modular Dual-Drum Abrasive Peeler + Perforated Grater", which nobody can type in. 15 requirements, all Complete, with Requirements 15, Fixed 13, Strong 2, Wish 0 and TBD or gaps 0, and 6 loads with Loads verified "6 of 6". Dyn Factor 2 on LD-03 shows 63.66 at once, and 0.8 says "Enter 1 or more." TBD as the tolerance of RQN-04 says "TBD or gap", and G-3.1 names it. As supervisor.cl3@university.example there is nothing to type in, and a row takes a comment. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
    },
    {
      screen: "Math & Constr Groups (RDP-397)",
      loginAs: kwabena.email,
      path: `/projects/<the id of ${requestId}>/tools/02C-P5a.3-4`,
      expect:
        '14 groups with their results, such as "MM-6: 0.212 mm; MM-7: 3.8" on CG-01, and Groups verified "14 of 14". Under them 8 calculations, each a card at every width with only the inputs of its equation: 7.069 m/s, 31.831 N·m, 6.004 MPa, 32.067 MPa, 0.5 mm, 0.212 mm, 3.8 and 24.5 k-hrs, all Pass, Calculations passed "8 of 8" and Lowest safety factor 2.042. A bending moment of 272 on MM-4 shows 102.614 MPa, 1.997 and Fail at once, and its card turns red. Another equation shows its own inputs and keeps Diameter when both use it. Add row gives MM-9, and Own calculation asks for an equation, a result, a unit and a check. Without MM-5 the other IDs stay, and CG-07 says "MM-5 is not one of the options". Reset the database afterwards.',
    },
    {
      screen: "Prelim Layout (RDP-398)",
      loginAs: kwabena.email,
      path: `/projects/<the id of ${requestId}>/tools/02C-P5a.5`,
      expect:
        'Overall machine size has Length 850/820 (Room Left 30), Width 700/660 (40) and Height 950/910 (40), set by RQN-02. 6 locked zones with CG-14 under "Groups not in any zone", Zones locked "6 of 6", Estimated dry mass "64.4 kg", Maximum dry mass "65 kg", Mass left "0.6 kg left", and the preliminary layout drawing. Changing ZON-05 mass to 15 shows "0.4 kg over" in red at once; a machine length of 860 shows "10 mm over" in red, and a zone length over the machine says "This is more than the machine\'s length." Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "Definitive Spec (RDP-398)",
      loginAs: kwabena.email,
      path: `/projects/<the id of ${requestId}>/tools/02C-P5b.1-2`,
      expect:
        '12 parts with Parts specified 12, Pieces 13, BOM total "GHS 4,280", Budget cap "GHS 4,200", Left in the budget "GHS 80 over" in red, and the definitive layout drawing. Changing the motor\'s unit cost from 950 to 870 shows "0 left" at once and passes G-3.7. Two parts with the same CAD File Name show the duplicate message on both rows. Emptying Other Strength Basis on PRT-08 says "Pick a calculation or say what it is based on." Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "CAD Clash & DFMA (RDP-398)",
      loginAs: kwabena.email,
      path: `/projects/<the id of ${requestId}>/tools/02C-S02.3.3`,
      expect:
        '6 CAD sub-assemblies with CAD-06 on WIP (Fits Locked? No), Clean "5 of 6", Hard clashes 0, Fits locked "5 of 6" and BOM lines 22. Setting CAD-06 Fits Locked? to Yes turns it Clean at once; typing 1 under Hard Clashes turns it back to WIP. Changing BOM Lines changes DFM-01 Actual at once. DFM-04 reads 65 and 64.4 from the limit and Prelim Layout; DFM-05 at 85 is "Not met" on a red row, and at 100 turns Pass. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "The checks and approval of the third phase (RDP-398)",
      loginAs: kwabena.email,
      path: `/projects/<the id of ${requestId}>/phases/02C`,
      expect:
        "All five screens of 02C (0 wrong) and nine checks: G-3.1 to G-3.6 pass; G-3.7 fails (GHS 80 over), G-3.8 fails (Not clean: CAD-06.) and G-3.9 fails (Not met: DFM-05.). Release list has REL-01, REL-02 and REL-04 on Checked, REL-03 on Not checked, and DE, AN and CA unsigned. Fixing the motor cost (870), CAD-06 (Fits Locked? Yes), DFM-05 (100) and REL-03 (Checked), signing as DE, AN and CA, and submitting lets supervisor.cl3@university.example approve the phase and open P4. Reset the database afterwards.",
    },
  ],
}
