import { createFakeTransport } from "@imhogen/engine/email"
import { rolesOn } from "@imhogen/engine/permissions"
import { currentRecordId } from "@imhogen/engine/records/screen"
import { and, eq } from "drizzle-orm"

import type { Database } from "@/db"
import { phaseReleases, phaseSubmissions, type ServiceTrack } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { gateOf } from "@/lib/gates"
import { phaseAfter, routes } from "@/lib/project-routes"
import { movePhase, openPhase } from "@/server/phases/change-phases"
import { openThesisOnly } from "@/server/phases/decide-phase"
import { readPhase } from "@/server/phases/read-phase"
import { phasesOf } from "@/server/phases/read-phases"
import { saveScreen } from "@/server/phases/save-screen"
import { signPhase, tickRelease } from "@/server/phases/sign-phase"
import { submitPhase } from "@/server/phases/submit-phase"
import { lockProject } from "@/server/projects/with-project"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

import { seededResearch } from "./seed-data"
import { startScreens } from "./seed-reviews"
import { sampleProject, workingDaysBefore, type IdOf } from "./seed-supervisors"

type Seeded = (typeof seededResearch)[number]

// The phases before the one with the result. Most have no screens yet, so all are
// approved with no submission, one each working day, and the phase itself opens.
export async function passEarlier(
  database: Database,
  projectId: string,
  actor: string,
  {
    track,
    phase: until,
    approvedDaysAgo,
  }: { track: ServiceTrack; phase: Workbook; approvedDaysAgo: number }
) {
  const { phases } = routes[track]

  const earlier = phases.slice(
    0,
    phases.findIndex(({ workbook }) => workbook === until)
  )

  for (const [index, { workbook }] of earlier.entries()) {
    const now = workingDaysBefore(
      approvedDaysAgo + earlier.length - 1 - index,
      new Date()
    )

    await database.transaction(async (transaction) => {
      await lockProject(transaction, projectId)

      const stored = (await phasesOf(transaction, projectId)).find(
        (each) => each.workbook === workbook
      )

      if (stored?.state !== "open") {
        return
      }

      const by = { transaction, actor, projectId }

      await movePhase(by, { workbook, from: "open", to: "approved", now })
      await openPhase(by, {
        workbook: phaseAfter(track, workbook)!.workbook,
        now,
      })
    })
  }
}

async function seedOne(database: Database, seeded: Seeded, idOf: IdOf) {
  const { requestId, student, supervisor, phase, screens, submitted } = seeded
  const project = await sampleProject(database, requestId)

  if (project?.status !== "active" || project.serviceTrack !== "AC-RD") {
    return
  }

  const projectId = project.id
  const workbook: Workbook = phase
  const at = { projectId, workbook }

  // Seeding never sends a real email.
  const as = async ({ email }: { email: string }) => ({
    database,
    actor: await idOf(email),
    transport: createFakeTransport(),
  })

  const team = await as(student)
  const lecturer = await as(supervisor)
  const held = await rolesOn(database, team.actor, projectId)

  // Someone may have changed the team or its supervisor by hand.
  if (
    !submitted.roles.every((role) => held.includes(role)) ||
    !(await isConfirmedSupervisor(database, {
      projectId,
      personId: lecturer.actor,
    }))
  ) {
    return
  }

  await passEarlier(database, projectId, lecturer.actor, {
    track: project.serviceTrack,
    phase,
    approvedDaysAgo: seeded.approvedDaysAgo,
  })

  const stateNow = async () =>
    (await phasesOf(database, projectId)).find(
      (each) => each.workbook === workbook
    )?.state

  const submissionsNow = () =>
    database
      .select({ id: phaseSubmissions.id })
      .from(phaseSubmissions)
      .where(
        and(
          eq(phaseSubmissions.projectId, projectId),
          eq(phaseSubmissions.workbook, workbook)
        )
      )

  if ((await stateNow()) === "open" && (await submissionsNow()).length === 0) {
    const now = workingDaysBefore(submitted.daysAgo, new Date())

    for (const screen of screens) {
      if (!(await currentRecordId(database, projectId, screen.toolId))) {
        await saveScreen({ ctx: team, input: { projectId, ...screen } })
      }
    }

    // Yes to each release row that nobody has answered yet.
    const answered = await database
      .select({ item: phaseReleases.item })
      .from(phaseReleases)
      .where(
        and(
          eq(phaseReleases.projectId, projectId),
          eq(phaseReleases.workbook, workbook)
        )
      )

    for (const { id } of gateOf(workbook).releases) {
      if (!answered.some(({ item }) => item === id)) {
        await tickRelease({
          ctx: team,
          input: { ...at, item: id, isChecked: true },
          now,
        })
      }
    }

    for (const role of submitted.roles) {
      const { version, signOffs, isComplete } = await readPhase({
        ctx: team,
        input: at,
      })

      if (!isComplete) {
        return
      }

      if (signOffs.some(({ key, date }) => key === role && !date)) {
        await signPhase({
          ctx: team,
          input: { ...at, role, version, comment: "" },
          now,
        })
      }
    }

    await startScreens(database, at, submitted.daysAgo, new Date())
    await submitPhase({ ctx: team, input: at, now })
  }

  if (!seeded.thesisOnly) {
    return
  }

  const { waitingId } = await readPhase({ ctx: lecturer, input: at })

  // Only the submission the seed made. A later one is someone's own, to decide by hand.
  if (waitingId && (await submissionsNow()).length === 1) {
    const { daysAgo, reason } = seeded.thesisOnly

    await openThesisOnly({
      ctx: lecturer,
      input: { ...at, submissionId: waitingId, usedUp: [], reason },
      now: workingDaysBefore(daysAgo, new Date()),
    })
  }

  const { chapter } = seeded.thesisOnly
  const last = routes["AC-RD"].phases.at(-1)!.workbook

  const isWriting = (await phasesOf(database, projectId)).some(
    (each) => each.workbook === last && each.state === "open"
  )

  // Only the first time: a team that goes on by hand keeps what it did.
  if (
    isWriting &&
    !(await currentRecordId(database, projectId, chapter.toolId))
  ) {
    await saveScreen({ ctx: team, input: { projectId, ...chapter } })
  }
}

// The two research projects whose feasibility phase ended badly: one that waits for
// the supervisor, and one approved for the thesis only. Runs after seedProjects, which
// opens their first phase. Each step runs only on what the one before it left, so a
// seed that stopped halfway goes on, and what someone decided by hand stays.
export async function seedResearch(
  database: Database,
  idOf: IdOf
): Promise<void> {
  for (const seeded of seededResearch) {
    await seedOne(database, seeded, idOf)
  }
}
