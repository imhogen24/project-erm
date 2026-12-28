import { createFakeTransport } from "@imhogen/engine/email"
import { rolesOn } from "@imhogen/engine/permissions"

import type { Database } from "@/db"
import type { JsonObject } from "@/db/schema"
import { toolIdOf } from "@/lib/tool-id"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

import { daysSince, THESIS_PROJECT, thesisLead } from "./samples/rdp-399"
import { mensahBonsu, seededPrototype } from "./seed-data"
import {
  handPhase,
  phaseStateOf,
  seedFirstTwoProductPhases,
  type HandedPhase,
} from "./seed-product-phases"
import { passEarlier } from "./seed-research"
import { fillScreens } from "./seed-screens"
import { sampleProject, type IdOf } from "./seed-supervisors"
import { seedThesisReview } from "./seed-thesis-review"

const chapter = (id: string, values: JsonObject) => ({
  by: thesisLead,
  toolId: toolIdOf("02G", id),
  values,
})

// The three chapters the team has started, out of ten.
const chapters = [
  chapter("CH-02", {
    sections: [
      {
        heading: "Summary",
        text: "Peeling cassava by hand is slow, and the wash water ends up on the floor. This thesis describes the design, the building and the testing of a peeler with a drip tray.\n\nThe prototype met every target but one: water still drips at the lip of the chute after a long washdown.",
      },
    ],
    pages: 2,
  }),
  chapter("CH-03", {
    sections: [
      {
        heading: "What the machine must do",
        text: "The design brief asks for a peeler that one operator can run, clean and lift the tray off without tools. The master specification turns this into targets that can be measured.",
        approved: "02A-P1.6:specifications",
      },
      {
        heading: "Where the system ends",
        text: "The machine starts at the hopper and ends at the discharge chute. Washing the roots before, and grating them after, are outside it.",
        approved: "02A-P1.1:contextDiagram",
      },
    ],
    pages: 8,
  }),
  chapter("CH-04", {
    sections: [
      {
        heading: "Comparing the concepts",
        text: "The Believe score and the weighted Pugh total point to the same concept.",
        approved: "02B-P4.3:pugh",
      },
    ],
    pages: 10,
  }),
]

// The last of the three phases that have no screens yet was approved.
const EARLIER_APPROVED = "2026-11-30"

const tests: HandedPhase = {
  workbook: "02F",
  roles: ["PL", "CA", "TE"],
  records: [{ by: thesisLead, ...seededPrototype.screen }],
  submitted: "2026-12-15",
  decided: "2026-12-16",
  failed: {
    ...seededPrototype.explained,
    reason: "Every safety check passed. Write the drip up as a limitation.",
  },
}

// The product design project whose thesis is being written: its first two phases and
// its tests went through the app's own steps, on the days above, and the last phase is
// open. Runs after seedProjects, which opens its first phase. Each step runs only on
// what the one before it left, so a seed that stopped halfway goes on, and what someone
// changed by hand stays.
export async function seedThesis(
  database: Database,
  idOf: IdOf
): Promise<void> {
  const project = await sampleProject(database, THESIS_PROJECT)

  if (project?.status !== "active" || project.serviceTrack !== "AC-PD") {
    return
  }

  const projectId = project.id

  // Seeding never sends a real email.
  const as = async ({ email }: { email: string }) => ({
    database,
    actor: await idOf(email),
    transport: createFakeTransport(),
  })

  const team = await as(thesisLead)
  const lecturer = await as(mensahBonsu)
  const held = await rolesOn(database, team.actor, projectId)

  if (
    !(["PL", "DE", "AN", "CA", "TE"] as const).every((role) =>
      held.includes(role)
    ) ||
    !(await isConfirmedSupervisor(database, {
      projectId,
      personId: lecturer.actor,
    }))
  ) {
    return
  }

  if (
    !(await seedFirstTwoProductPhases(database, idOf, {
      projectId,
      requestId: THESIS_PROJECT,
      leader: thesisLead,
      team,
      lecturer,
    }))
  ) {
    return
  }

  if ((await phaseStateOf(database, projectId, tests.workbook)) === undefined) {
    await passEarlier(database, projectId, lecturer.actor, {
      track: "AC-PD",
      phase: tests.workbook,
      approvedDaysAgo: daysSince(EARLIER_APPROVED),
    })
  }

  if (
    !(await handPhase(database, idOf, {
      projectId,
      requestId: THESIS_PROJECT,
      team,
      lecturer,
      handed: tests,
    }))
  ) {
    return
  }

  // Only the first time: a team that goes on by hand keeps what it did.
  await fillScreens(
    database,
    { projectId, requestId: THESIS_PROJECT, records: chapters },
    idOf
  )
  await seedThesisReview(projectId, { team, lecturer })
}
