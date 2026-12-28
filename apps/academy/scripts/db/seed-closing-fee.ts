import { createFakeTransport } from "@imhogen/engine/email"
import { rolesOn } from "@imhogen/engine/permissions"

import type { Database } from "@/db"
import type { JsonObject } from "@/db/schema"
import { toolIdOf } from "@/lib/tool-id"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

import {
  CLOSING_FEE_PROJECT,
  feeLead,
  kofi,
  kwabena,
  maame,
} from "./samples/rdp-447"
import { mensahBonsu, type SeedPerson } from "./seed-data"
import {
  daysSince,
  phaseStateOf,
  seedFirstTwoProductPhases,
} from "./seed-product-phases"
import { passEarlier } from "./seed-research"
import { seedSplitFee } from "./seed-split-fee"
import { fillScreens } from "./seed-screens"
import { sampleProject, type IdOf } from "./seed-supervisors"

const chapter = (id: string, values: JsonObject) => ({
  by: feeLead,
  toolId: toolIdOf("02G", id),
  values,
})

// The two chapters the team has started, so there is a thesis to export.
const chapters = [
  chapter("CH-02", {
    sections: [
      {
        heading: "Summary",
        text: "A cassava grater on a folding stand that one person carries to a market and sets up level in five minutes.",
      },
    ],
    pages: 2,
  }),
  chapter("CH-03", {
    sections: [
      {
        heading: "What the machine must do",
        text: "The stand folds flat for a motor tricycle and keeps the drum level on uneven ground.",
        approved: "02A-P1.6:specifications",
      },
    ],
    pages: 6,
  }),
]

// Brings a product design project of Mechanical at KNUST to its last phase, as the two
// finished graters are (seed-final-approval.ts), and stops there. Gives the ID of the
// project, or nothing when it is not as the seed left it.
// Safe to run again: what somebody changed by hand stays.
export async function seedToLastPhase(
  database: Database,
  idOf: IdOf,
  {
    requestId,
    leader: lead,
    records,
  }: {
    requestId: string
    leader: SeedPerson
    records: Parameters<typeof fillScreens>[1]["records"]
  }
): Promise<string | undefined> {
  const project = await sampleProject(database, requestId)

  if (project?.status !== "active" || project.serviceTrack !== "AC-PD") {
    return undefined
  }

  const projectId = project.id

  // Seeding never sends a real email.
  const as = async ({ email }: { email: string }) => ({
    database,
    actor: await idOf(email),
    transport: createFakeTransport(),
  })

  const leader = await as(lead)
  const lecturer = await as(mensahBonsu)
  const held = await rolesOn(database, leader.actor, projectId)

  if (
    !(["PL", "DE", "AN"] as const).every((role) => held.includes(role)) ||
    !(await isConfirmedSupervisor(database, {
      projectId,
      personId: lecturer.actor,
    })) ||
    !(await seedFirstTwoProductPhases(database, idOf, {
      projectId,
      requestId,
      leader: lead,
      team: leader,
      lecturer,
    }))
  ) {
    return undefined
  }

  if ((await phaseStateOf(database, projectId, "02G")) === undefined) {
    await passEarlier(database, projectId, lecturer.actor, {
      track: "AC-PD",
      phase: "02G",
      approvedDaysAgo: daysSince("2026-12-10"),
    })
  }

  await fillScreens(database, { projectId, requestId, records }, idOf)

  return projectId
}

// Cassava Grater with Folding Stand: its closing fee is split, two of the four have paid,
// and one of them paid a second time.
export async function seedClosingFee(
  database: Database,
  idOf: IdOf
): Promise<void> {
  const projectId = await seedToLastPhase(database, idOf, {
    requestId: CLOSING_FEE_PROJECT,
    leader: feeLead,
    records: chapters,
  })

  if (!projectId) {
    return
  }

  const idsOf = (people: { email: string }[]) =>
    Promise.all(people.map(({ email }) => idOf(email)))

  await seedSplitFee(database, {
    projectId,
    startedAt: new Date("2026-12-14T10:00:00Z"),
    remindedAt: new Date("2026-12-16T10:30:00Z"),
    payers: await idsOf([feeLead, kwabena]),
    others: await idsOf([maame, kofi]),
    paidTwice: await idOf(feeLead.email),
  })
}
