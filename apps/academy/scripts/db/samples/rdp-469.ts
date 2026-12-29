import type { Database } from "@/db"
import { dayOf, plus } from "@/lib/project-calendar"

import {
  atKnust,
  firstPhase,
  limitsSetBy,
  mensahBonsu,
  type SeedPerson,
  type SeedProject,
} from "../seed-data"
import type { IdOf } from "../seed-supervisors"
import type { Sample } from "./sample"

export const OVERVIEW_WORKSPACE = "Agro Machines Studio 2026"

export const OVERVIEW_LATE_PROJECT = "IGA-2026-469"

export const OVERVIEW_WAITING_PROJECT = "IGA-2026-469-2"

export const OVERVIEW_SETUP_PROJECT = "IGA-2026-469-3"

export const OVERVIEW_CLOSED_PROJECT = "IGA-2026-469-4"

const student = (name: string, email: string, phone: string): SeedPerson => ({
  name,
  email: `${email}@university.example`,
  details: atKnust("student", phone),
})

export const selormOwner = student(
  "Selorm Agbeko",
  "overview.owner",
  "+233 24 469 4691"
)

export const efuaLate = student(
  "Efua Asante",
  "overview.late",
  "+233 24 469 4692"
)

export const kojoSetup = student(
  "Kojo Antwi",
  "overview.setup",
  "+233 24 469 4693"
)

const today = dayOf(new Date())

// 16 weeks (112 days): P1 target sits 12-14 days after start, P2 sits 26-28 days after.
// Starting 19 days ago puts only P1 before today and keeps P2 ahead.
const lateStart = plus(today, -19)

// Starting 5 days ago puts P1 7-9 days ahead of today.
const waitingStart = plus(today, -5)

const setupStart = plus(today, 7)

const closedStart = plus(today, -10)

const sharedSupervisor = {
  teamKind: "university_course" as const,
  group: "knustMechanical" as const,
  supervisor: {
    name: mensahBonsu.name,
    email: mensahBonsu.email,
    phone: "+233 50 123 4567",
    title: "Senior Lecturer (Course PM)",
  },
  supervisorAccepted: mensahBonsu,
}

const lateProject: SeedProject = {
  ...sharedSupervisor,
  requestId: OVERVIEW_LATE_PROJECT,
  name: "Cassava Grater with Safety Interlock",
  serviceTrack: "AC-PD",
  workspace: OVERVIEW_WORKSPACE,
  team: [{ person: efuaLate, role: "PL" }],
  leaderAlso: ["DE", "AN", "CA", "TE"],
  details: {
    problemStatement:
      "Smallholder processors grate cassava on exposed spinning drums that cause hand injuries. Design a cassava grater with an interlocked hopper guard that stops the drum whenever the lid opens.",
    academicLevel: "final_year_capstone",
    defenceDate: plus(lateStart, 112),
    durationWeeks: 16,
    output: "machine",
  },
  proposedFrom: lateStart,
  isAgreed: true,
  calendarDaysAgo: 15,
  askedDaysAgo: 16,
}

const waitingProject: SeedProject = {
  ...sharedSupervisor,
  requestId: OVERVIEW_WAITING_PROJECT,
  name: "Palm Kernel Cracker",
  serviceTrack: "AC-PD",
  workspace: OVERVIEW_WORKSPACE,
  team: [{ person: selormOwner, role: "PL" }],
  leaderAlso: ["DE", "AN", "CA", "TE"],
  details: {
    problemStatement:
      "Cracking palm kernels by hand between stones is slow and shatters whole kernels. Design a centrifugal cracker that separates whole kernels from shells at 120 kg/hr.",
    academicLevel: "final_year_capstone",
    defenceDate: plus(waitingStart, 112),
    durationWeeks: 16,
    output: "machine",
  },
  proposedFrom: waitingStart,
  isAgreed: true,
  calendarDaysAgo: 4,
  askedDaysAgo: 5,
}

const setupProject: SeedProject = {
  ...sharedSupervisor,
  requestId: OVERVIEW_SETUP_PROJECT,
  name: "Pedal Maize Sheller",
  serviceTrack: "AC-PD",
  workspace: OVERVIEW_WORKSPACE,
  team: [{ person: kojoSetup, role: "PL" }],
  leaderAlso: ["DE", "AN", "CA", "TE"],
  details: {
    problemStatement:
      "Off-grid farmers shell dried maize cobs by hand, causing wrist strain and high grain loss. Design a pedal-driven sheller that cleans 80 kg/hr with under 2% cracked grain.",
    academicLevel: "final_year_capstone",
    defenceDate: plus(setupStart, 112),
    durationWeeks: 16,
    output: "machine",
  },
  proposedFrom: setupStart,
  isAgreed: false,
  calendarDaysAgo: 1,
  askedDaysAgo: 2,
}

const closedProject: SeedProject = {
  ...sharedSupervisor,
  requestId: OVERVIEW_CLOSED_PROJECT,
  name: "Groundnut Roaster",
  serviceTrack: "AC-PD",
  workspace: OVERVIEW_WORKSPACE,
  team: [{ person: efuaLate, role: "PL" }],
  leaderAlso: ["DE", "AN", "CA", "TE"],
  details: {
    problemStatement:
      "Open-pan groundnut roasting burns outer shells before the nuts cook evenly. Design a hand-cranked drum roaster with baffled heat distribution.",
    academicLevel: "final_year_capstone",
    defenceDate: plus(closedStart, 112),
    durationWeeks: 16,
    output: "machine",
  },
  askedDaysAgo: 10,
}

const overviewPath =
  "/w/<the id of Agro Machines Studio 2026, from the address of Your projects>/teams"

// A Studio AI workspace with four teams in different states for Team overview:
// one late on P1, one waiting on P1 review (owned by the workspace owner), one
// setting up with a proposed calendar, and one closed early.
export const teamOverviewSample: Sample = {
  people: [selormOwner, efuaLate, kojoSetup],
  workspaces: [
    {
      name: OVERVIEW_WORKSPACE,
      plan: "studio_ai",
      owner: selormOwner,
      members: [efuaLate, kojoSetup],
    },
  ],
  project: lateProject,
  alsoProject: [waitingProject, setupProject, closedProject],
  screens: [
    {
      requestId: OVERVIEW_WAITING_PROJECT,
      records: firstPhase(selormOwner, selormOwner),
    },
  ],
  reviews: [
    {
      requestId: OVERVIEW_WAITING_PROJECT,
      limits: limitsSetBy(mensahBonsu),
      releasedBy: selormOwner,
      submitted: {
        signatures: [
          { by: selormOwner, role: "PL" },
          { by: selormOwner, role: "DE" },
          { by: selormOwner, role: "AN" },
        ],
        by: selormOwner,
        daysAgo: 3,
      },
    },
  ],
  more: async (database: Database, idOf: IdOf) => {
    // Loaded only when it runs: seed-supervisors reads the list of all samples,
    // which this file is in.
    const { sampleProject } = await import("../seed-supervisors")
    const project = await sampleProject(database, OVERVIEW_CLOSED_PROJECT)

    if (!project || project.status !== "active") {
      return
    }

    const { closeProject } = await import("@/server/projects/close-project")

    await closeProject({
      ctx: { database, actor: await idOf(efuaLate.email) },
      input: {
        projectId: project.id,
        reason: "The team moved to the cassava grater project instead.",
      },
    })
  },
  previews: [
    {
      screen: "Team overview (RDP-469)",
      loginAs: selormOwner.email,
      path: overviewPath,
      expect:
        'Team overview sits in the Work group before Plan, and Search (Ctrl+K) finds it too. Under the title it reads "3 teams, 1 late, 2 waiting for approval". The rows are in order: 1. Cassava Grater with Safety Interlock (plain text, P1 Open, target date in red), 2. Palm Kernel Cracker (link to the project, P1 In review, "P1 Brief and specifications", "3 working days, supervisor"), 3. Pedal Maize Sheller (plain text, Setting up, "Calendar", "1 working day, supervisor"). Show on Late leaves only Cassava Grater; Waiting for approval leaves Palm Kernel Cracker and Pedal Maize Sheller; Finished and closed leaves only Groundnut Roaster (Closed); the counts under the title never change. Searching "kojo" finds Pedal Maize Sheller; searching "zzz" says "No team matches" with Clear search. Reloading keeps the search and choice. As overview.late@university.example or supervisor.cl3@university.example there is no link and the address says "Page not found". Check light, dark, the keyboard alone and 375px, where each row is a card.',
    },
  ],
}
