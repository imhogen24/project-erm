import { createFakeTransport } from "@imhogen/engine/email"
import { rolesOn } from "@imhogen/engine/permissions"

import type { Database } from "@/db"
import type { JsonObject } from "@/db/schema"
import { firstWorkbook } from "@/lib/project-routes"
import { toolIdOf } from "@/lib/tool-id"
import { sampleChoiceSettled } from "@/samples/concept-choice"
import {
  sampleBuildSafetyPassed,
  sampleProtoKitPassed,
  sampleTestsOfSheet,
} from "@/samples/prototype"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

import {
  conceptSigners,
  layoutRecords,
  layoutSigners,
  partsRecords,
  partsSigners,
  prototypeCap,
  prototypeRecords,
  simulationRecords,
  withTestedSpecs,
} from "./peeler-answers"
import { THESIS_PROJECT, thesisLead } from "./samples/rdp-399"
import {
  firstPhase,
  mensahBonsu,
  secondPhase,
  seededPrototype,
} from "./seed-data"
import {
  at9,
  handPhase,
  phaseSubmissionsOf,
  setProductLimits,
  type HandedPhase,
} from "./seed-product-phases"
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

const first: HandedPhase = {
  workbook: "02A",
  roles: ["PL", "DE", "AN"],
  records: withTestedSpecs(firstPhase(thesisLead, thesisLead)),
  submitted: "2026-09-30",
  decided: "2026-10-01",
}

const second: HandedPhase = {
  workbook: "02B",
  roles: ["PL", "DE", "AN"],
  // With every risk settled, so the phase can be submitted.
  records: secondPhase(thesisLead, sampleChoiceSettled),
  submitted: "2026-10-15",
  decided: "2026-10-16",
}

// The three phases between the concepts and the tests, on the days before 1 December.
const between: HandedPhase[] = [
  {
    workbook: "02C",
    roles: layoutSigners,
    records: layoutRecords(thesisLead),
    submitted: "2026-11-25",
    decided: "2026-11-26",
  },
  {
    workbook: "02D",
    roles: conceptSigners,
    records: simulationRecords(thesisLead),
    submitted: "2026-11-26",
    decided: "2026-11-27",
  },
  {
    workbook: "02E",
    roles: partsSigners,
    records: partsRecords(thesisLead),
    submitted: "2026-11-27",
    decided: "2026-11-30",
  },
]

const tests: HandedPhase = {
  workbook: "02F",
  roles: ["PL", "CA", "TE"],
  records: [
    ...prototypeRecords(thesisLead, {
      kit: sampleProtoKitPassed,
      safety: sampleBuildSafetyPassed,
      tests: sampleTestsOfSheet,
    }),
  ],
  submitted: "2026-12-15",
  decided: "2026-12-16",
  failed: {
    ...seededPrototype.explained,
    reason: "Every safety check passed. Write the drip up as a limitation.",
  },
}

// The product design project whose thesis is being written: every phase up to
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
    ![first, second, ...between, tests].every(({ roles }) =>
      roles.every((role) => held.includes(role))
    ) ||
    !(await isConfirmedSupervisor(database, {
      projectId,
      personId: lecturer.actor,
    }))
  ) {
    return
  }

  if (
    (await phaseSubmissionsOf(database, projectId, firstWorkbook("AC-PD")))
      .length === 0
  ) {
    await setProductLimits(database, lecturer, projectId, at9(first.submitted), [
      prototypeCap,
    ])
  }

  for (const handed of [first, second, ...between, tests]) {
    if (
      !(await handPhase(database, idOf, {
        projectId,
        requestId: THESIS_PROJECT,
        team,
        lecturer,
        handed,
      }))
    ) {
      return
    }
  }

  // Only the first time: a team that goes on by hand keeps what it did.
  await fillScreens(
    database,
    { projectId, requestId: THESIS_PROJECT, records: chapters },
    idOf
  )
  await seedThesisReview(projectId, { team, lecturer })
}
