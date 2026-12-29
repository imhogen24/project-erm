import type { Database } from "@/db"
import type { JsonObject } from "@/db/schema"
import { AT_LEAST } from "@/lib/spec-lists"
import { RESEARCH_VAULT } from "@/lib/tool-id"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"
import { PRODUCT } from "@/workbooks/04H/vault-tables"

import {
  atKnust,
  mensahBonsu,
  type SeedPerson,
  type SeedProject,
} from "../seed-data"
import { daysSince } from "../seed-product-phases"
import { passEarlier } from "../seed-research"
import { fillScreens } from "../seed-screens"
import { sampleProject, type IdOf } from "../seed-supervisors"
import type { Sample } from "./sample"

// Research that can still start a design project, whose last phase has just opened. It may
// pay for itself alone, or for itself and one linked design.

export const LINKED_FEE_PROJECT = "IGA-2026-448"

const WORKSPACE = "Tunnel Dryer Team 2026"

const student = (name: string, email: string, phone: string): SeedPerson => ({
  name,
  email: `${email}@university.example`,
  details: atKnust("student", phone),
})

const yaw = student("Yaw Amankwah", "fee.research", "+233 24 448 4481")

const akosua = student("Akosua Nkrumah", "fee.partner", "+233 24 448 4482")

const project: SeedProject = {
  requestId: LINKED_FEE_PROJECT,
  name: "Tunnel Dryer for Cassava Chips",
  serviceTrack: "AC-RD",
  workspace: WORKSPACE,
  team: [
    { person: yaw, role: "PL" },
    { person: akosua, role: "AN" },
  ],
  leaderAlso: ["DE", "TE"],
  details: {
    problemStatement:
      "Cassava chips dried on the roadside take three days, pick up sand and mould when it rains. Find out whether a solar tunnel dryer brings a batch of 200 kg to 12% moisture within one day.",
    academicLevel: "final_year_capstone",
    defenceDate: "2027-01-11",
    durationWeeks: 16,
    output: "research",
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
  proposedFrom: "2026-09-21",
  isAgreed: true,
  calendarDaysAgo: daysSince("2026-09-18"),
  askedDaysAgo: daysSince("2026-09-16"),
}

// One handoff to a product design, with a target. The rest of P8.3 is still to do.
const handedOn: JsonObject = {
  handoffs: [
    {
      name: "Solar Tunnel Dryer for 200 kg",
      becomes: PRODUCT,
      scope: "A tunnel dryer that takes a batch of 200 kg of cassava chips",
      shown: "A small tunnel brought chips to 12% moisture within one day",
      open: "An even flow of air over trays of full size",
      priority: "High",
      owner: "DE",
    },
  ],
  designTargets: [
    {
      for: "HND-01",
      property: "Pr1 Function",
      parameter: "Batch size",
      priority: "F",
      comparison: AT_LEAST,
      target: 200,
      unit: "kg",
    },
  ],
}

// Opens the last phase, every earlier one approved with no submission. No payment is
// started. Safe to run again: only a phase that is still open moves on.
async function reachThesis(database: Database, idOf: IdOf): Promise<void> {
  const made = await sampleProject(database, LINKED_FEE_PROJECT)

  if (made?.status !== "active" || made.serviceTrack !== "AC-RD") {
    return
  }

  const lecturer = await idOf(mensahBonsu.email)

  if (
    await isConfirmedSupervisor(database, {
      projectId: made.id,
      personId: lecturer,
    })
  ) {
    await passEarlier(database, made.id, lecturer, {
      track: "AC-RD",
      phase: "04H",
      approvedDaysAgo: daysSince("2026-12-16"),
    })
    // Without a handoff to a design there is nothing to pay GHS 320 for.
    await fillScreens(
      database,
      {
        projectId: made.id,
        requestId: LINKED_FEE_PROJECT,
        records: [{ by: yaw, toolId: RESEARCH_VAULT, values: handedOn }],
      },
      idOf
    )
  }
}

export const linkedFeeSample: Sample = {
  people: [yaw, akosua],
  workspaces: [
    {
      name: WORKSPACE,
      plan: "academy_free",
      owner: yaw,
      members: [akosua],
    },
  ],
  project,
  more: reachThesis,
  previews: [
    {
      screen: "Choosing what to pay for, and splitting it (RDP-448)",
      loginAs: yaw.email,
      path: `/projects/<the id of ${LINKED_FEE_PROJECT}, from its tile>/closing-fee`,
      expect:
        'The chip says Not paid. Start payment asks What do you pay for?, as P8.3 has a handoff to a product design, with This project, GHS 200 and This project and one linked design project, GHS 320, then How do you pay?, with One person pays it all and Split equally. Continue with nothing picked marks both, and each message goes with a pick. With GHS 320 picked, Split equally says "2 students, GHS 160 each". After Continue the focus is on Pay my share, GHS 160, Fee has For "This project and one linked design project", and Shares says "0 of 2 shares paid". fee.partner@university.example has a line in the bell, "Your share of the closing fee of Tunnel Dryer for Cassava Chips is GHS 160". Change opens the same dialog with the answers, and is gone once one of them has paid. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
  ],
}
