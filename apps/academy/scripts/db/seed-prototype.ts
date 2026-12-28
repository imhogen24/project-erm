import { createFakeTransport } from "@imhogen/engine/email"
import { rolesOn } from "@imhogen/engine/permissions"
import { currentRecordId } from "@imhogen/engine/records/screen"
import { and, eq, inArray } from "drizzle-orm"

import type { Database } from "@/db"
import { projectLimits, toolRecords } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { gateOf } from "@/lib/gates"
import { phaseAfter } from "@/lib/project-routes"
import { sampleChoiceSettled } from "@/samples/concept-choice"
import {
  sampleBuildSafetyPassed,
  sampleProtoKitPassed,
} from "@/samples/prototype"
import { changeLimit } from "@/server/limits/change-limit"
import { explainTest } from "@/server/phases/explain-test"
import { phasesOf } from "@/server/phases/read-phases"
import { saveScreen } from "@/server/phases/save-screen"
import { tickRelease } from "@/server/phases/sign-phase"
import { explanationsOf } from "@/server/phases/test-explanations"
import { isStudentRole } from "@/server/projects/project-people"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

import {
  layoutRecords,
  partsRecords,
  prototypeCap,
  prototypeRecords,
  simulationRecords,
  withTestedSpecs,
} from "./peeler-answers"
import {
  firstPhase,
  limitsSetBy,
  secondPhase,
  seededPrototype,
  type SeedPerson,
} from "./seed-data"
import { passEarlier } from "./seed-research"
import { startScreens } from "./seed-reviews"
import { fillScreens } from "./seed-screens"
import { sampleProject, type IdOf } from "./seed-supervisors"

// The screens of the phases before the tests, with everything passed.
const earlier = (by: SeedPerson) => [
  { workbook: "02A" as const, records: withTestedSpecs(firstPhase(by, by)) },
  {
    workbook: "02B" as const,
    records: secondPhase(by, sampleChoiceSettled),
  },
  { workbook: "02C" as const, records: layoutRecords(by) },
  { workbook: "02D" as const, records: simulationRecords(by) },
  { workbook: "02E" as const, records: partsRecords(by) },
]

// The project whose prototype fails one test: its phase of the tests is open, filled in
// and explained, and nobody signed. Runs after seedProjects, which opens its first
// phase. What is there already is left alone.
export async function seedPrototype(
  database: Database,
  idOf: IdOf
): Promise<void> {
  const { requestId, phase, screen, explained, ...seeded } = seededPrototype
  const project = await sampleProject(database, requestId)

  if (project?.status !== "active" || project.serviceTrack !== "AC-PD") {
    return
  }

  const projectId = project.id
  const at = { projectId, workbook: phase }
  const student = { database, actor: await idOf(seeded.student.email) }
  const supervisor = await idOf(seeded.supervisor.email)

  const stateOf = async (workbook: Workbook) =>
    (await phasesOf(database, projectId)).find(
      (each) => each.workbook === workbook
    )?.state

  // Someone may have changed the team or its supervisor by hand.
  if (
    !(await rolesOn(database, student.actor, projectId)).some(isStudentRole) ||
    !(await isConfirmedSupervisor(database, {
      projectId,
      personId: supervisor,
    }))
  ) {
    return
  }

  const set = await database
    .select({ limit: projectLimits.limit })
    .from(projectLimits)
    .where(eq(projectLimits.projectId, projectId))

  for (const { limit, value, reason } of [
    ...limitsSetBy(seeded.supervisor),
    prototypeCap,
  ]) {
    if (!set.some((each) => each.limit === limit)) {
      await changeLimit({
        // Seeding never sends a real email.
        ctx: { database, actor: supervisor, transport: createFakeTransport() },
        input: { projectId, limit, value, reason },
      })
    }
  }

  // Nobody on this team holds DE or AN, who sign the first five phases, so each is
  // filled in and then approved with no submission, one a working day.
  const before = earlier(seeded.student)

  for (const [index, { workbook, records }] of before.entries()) {
    const daysAgo = seeded.approvedDaysAgo + before.length - 1 - index

    if ((await stateOf(workbook)) === "open") {
      await fillScreens(database, { projectId, requestId, records }, idOf)
      await startScreens(database, { projectId, workbook }, daysAgo, new Date())
    }

    if ((await stateOf(workbook)) === "open") {
      // As an approval leaves them.
      await database
        .update(toolRecords)
        .set({ state: "locked" })
        .where(
          and(
            eq(toolRecords.projectId, projectId),
            inArray(
              toolRecords.toolId,
              records.map(({ toolId }) => toolId)
            )
          )
        )
    }

    await passEarlier(database, projectId, supervisor, {
      track: "AC-PD",
      phase: phaseAfter("AC-PD", workbook)!.workbook,
      approvedDaysAgo: daysAgo,
    })
  }

  const stored = (await phasesOf(database, projectId)).find(
    ({ workbook }) => workbook === phase
  )

  // Only the first time: a team that goes on by hand keeps what it did. Its texts come
  // last, so a seed that stopped halfway goes on.
  if (
    stored?.state !== "open" ||
    stored.version > 1 ||
    (await explanationsOf(database, at)).length > 0
  ) {
    return
  }

  await fillScreens(
    database,
    {
      projectId,
      requestId,
      records: prototypeRecords(seeded.student, {
        kit: sampleProtoKitPassed,
        safety: sampleBuildSafetyPassed,
      }),
    },
    idOf
  )

  if (!(await currentRecordId(database, projectId, screen.toolId))) {
    await saveScreen({ ctx: student, input: { projectId, ...screen } })
  }

  for (const { id: item } of gateOf(phase).releases) {
    await tickRelease({ ctx: student, input: { ...at, item, isChecked: true } })
  }

  await explainTest({ ctx: student, input: { ...at, ...explained } })
}
