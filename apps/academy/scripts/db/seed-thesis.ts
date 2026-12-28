import { createFakeTransport } from "@imhogen/engine/email"
import { rolesOn } from "@imhogen/engine/permissions"
import { and, eq } from "drizzle-orm"

import type { Database } from "@/db"
import { phaseSubmissions, projectLimits, type JsonObject } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import type { SigningRole } from "@/lib/phase-signers"
import { firstWorkbook } from "@/lib/project-routes"
import { toolIdOf } from "@/lib/tool-id"
import { changeLimit } from "@/server/limits/change-limit"
import { approvePhase, openThesisOnly } from "@/server/phases/decide-phase"
import { explainTest } from "@/server/phases/explain-test"
import { readPhase } from "@/server/phases/read-phase"
import { phasesOf } from "@/server/phases/read-phases"
import { signPhase, tickRelease } from "@/server/phases/sign-phase"
import { submitPhase } from "@/server/phases/submit-phase"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

import { daysSince, THESIS_PROJECT, thesisLead } from "./samples/rdp-399"
import {
  firstPhase,
  limitsSetBy,
  mensahBonsu,
  secondPhase,
  seededPrototype,
} from "./seed-data"
import { sampleChoiceSettled } from "@/samples/concept-choice"
import {
  sampleBuildSafetyPassed,
  sampleProtoKitPassed,
  sampleTestsOfSheet,
} from "@/samples/prototype"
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
import { startScreens } from "./seed-reviews"
import { seedThesisReview } from "./seed-thesis-review"
import { fillScreens } from "./seed-screens"
import { sampleProject, type IdOf } from "./seed-supervisors"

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

type Handed = {
  workbook: Workbook
  roles: SigningRole[]
  records: Parameters<typeof fillScreens>[1]["records"]
  // The days it was submitted and decided.
  submitted: string
  decided: string
  // With a failed test, it is approved for the thesis only.
  failed?: { testId: string; why: string; next: string; reason: string }
}

const at9 = (day: string) => new Date(`${day}T09:00:00Z`)

const first: Handed = {
  workbook: "02A",
  roles: ["PL", "DE", "AN"],
  records: withTestedSpecs(firstPhase(thesisLead, thesisLead)),
  submitted: "2026-09-30",
  decided: "2026-10-01",
}

const second: Handed = {
  workbook: "02B",
  roles: ["PL", "DE", "AN"],
  // With every risk settled, so the phase can be submitted.
  records: secondPhase(thesisLead, sampleChoiceSettled),
  submitted: "2026-10-15",
  decided: "2026-10-16",
}

// The three phases between the concepts and the tests, on the days before 1 December.
const between: Handed[] = [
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

const tests: Handed = {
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

  async function setLimits(now: Date) {
    const set = await database
      .select({ limit: projectLimits.limit })
      .from(projectLimits)
      .where(eq(projectLimits.projectId, projectId))

    for (const { limit, value, reason } of [
      ...limitsSetBy(mensahBonsu),
      prototypeCap,
    ]) {
      if (!set.some((each) => each.limit === limit)) {
        await changeLimit({
          ctx: lecturer,
          input: { projectId, limit, value, reason },
          now,
        })
      }
    }
  }

  // Fills a phase in, signs it and submits it, then decides it. Answers whether it is
  // approved.
  async function hand({
    workbook,
    roles,
    records,
    submitted,
    decided,
    failed,
  }: Handed): Promise<boolean> {
    const at = { projectId, workbook }
    const now = at9(submitted)

    if (
      (await stateOf(workbook)) === "open" &&
      (await submissionsOf(workbook)).length === 0
    ) {
      await fillScreens(
        database,
        { projectId, requestId: THESIS_PROJECT, records },
        idOf
      )
      await startScreens(database, at, daysSince(submitted), new Date())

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

      if (failed) {
        const { testId, why, next } = failed

        await explainTest({
          ctx: team,
          input: { ...at, testId, why, next },
          now,
        })
      }

      for (const role of roles) {
        const { version, signOffs, isComplete } = await view()

        // Someone changed an answer or a limit by hand.
        if (!isComplete && !failed) {
          return false
        }

        if (signOffs.some(({ key, date }) => key === role && !date)) {
          await signPhase({
            ctx: team,
            input: { ...at, role, version, comment: "" },
            now,
          })
        }
      }

      await submitPhase({
        ctx: team,
        input: { ...at, asksThesisOnly: failed !== undefined },
        now,
      })
    }

    const { waitingId } = await readPhase({ ctx: lecturer, input: at })

    // Only the submission the seed made. A later one is someone's own.
    if (waitingId && (await submissionsOf(workbook)).length === 1) {
      const deciding = {
        ctx: lecturer,
        input: { ...at, submissionId: waitingId },
        now: at9(decided),
      }

      await (failed
        ? openThesisOnly({
            ...deciding,
            input: { ...deciding.input, usedUp: [], reason: failed.reason },
          })
        : approvePhase(deciding))
    }

    return (await stateOf(workbook)) === "approved"
  }

  if ((await submissionsOf(firstWorkbook("AC-PD"))).length === 0) {
    await setLimits(at9(first.submitted))
  }

  for (const phase of [first, second, ...between, tests]) {
    if (!(await hand(phase))) {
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
