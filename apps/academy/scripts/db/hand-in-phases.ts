import { createFakeTransport } from "@imhogen/engine/email"
import { rolesOn } from "@imhogen/engine/permissions"
import { and, eq } from "drizzle-orm"

import type { Database } from "@/db"
import { phaseReleases, phaseSubmissions, projects } from "@/db/schema"
import type { ServiceTrack } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import type { SigningRole } from "@/lib/phase-signers"
import type { LimitKey } from "@/lib/project-limits"
import { changeLimit } from "@/server/limits/change-limit"
import { limitsNow } from "@/server/limits/read-limits"
import { approvePhase, openThesisOnly } from "@/server/phases/decide-phase"
import { readPhase } from "@/server/phases/read-phase"
import { phasesOf } from "@/server/phases/read-phases"
import { signPhase, tickRelease } from "@/server/phases/sign-phase"
import { submitPhase } from "@/server/phases/submit-phase"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

import type { SeedPerson } from "./seed-data"
import { startScreens } from "./seed-reviews"
import { fillScreens } from "./seed-screens"
import { sampleProject, workingDaysBefore, type IdOf } from "./seed-supervisors"

type Records = Parameters<typeof fillScreens>[1]["records"]

export type HandedPhase = {
  workbook: Workbook
  roles: readonly SigningRole[]
  records: Records
  // Set by the supervisor before the phase is handed in, each only while it is not set.
  limits?: readonly { limit: LimitKey; value: string; reason: string }[]
  // Given in place of an ordinary approval, for a phase with a bad result.
  thesisOnly?: { reason: string }
  // Working days before the seed.
  submitted: number
  approved: number
}

// Hands in later phases of a sample and has them approved, as the app does it. Each step
// runs only on what the one before it left, so a seed that stopped halfway goes on, and
// what somebody changed by hand stays. Gives nothing until all of them are approved, and
// then the project and a way to answer the release list of the open phase once.
export async function handInPhases(
  database: Database,
  idOf: IdOf,
  {
    requestId,
    name,
    serviceTrack,
    leader,
    team: members = [],
    supervisor,
    phases,
  }: {
    requestId: string
    // For a project created in `more` (not in `withSamples().projects`), its expected
    // name so seeding never touches a user's own project with the same ID.
    name?: string
    serviceTrack: ServiceTrack
    leader: SeedPerson
    // Additional team members whose roles sign phases alongside `leader`.
    team?: readonly SeedPerson[]
    supervisor: SeedPerson
    phases: readonly HandedPhase[]
  }
): Promise<
  | {
      projectId: string
      tickOnce: (workbook: Workbook, items: readonly string[]) => Promise<void>
    }
  | undefined
> {
  const project =
    name === undefined
      ? await sampleProject(database, requestId)
      : (
          await database
            .select()
            .from(projects)
            .where(eq(projects.requestId, requestId))
        ).find((found) => found.name === name)

  if (project?.status !== "active" || project.serviceTrack !== serviceTrack) {
    return undefined
  }

  const projectId = project.id
  const today = new Date()

  // Seeding never sends a real email.
  const as = async ({ email }: SeedPerson) => ({
    database,
    actor: await idOf(email),
    transport: createFakeTransport(),
  })

  const team = await as(leader)
  const lecturer = await as(supervisor)

  const students = await Promise.all(
    [leader, ...members].map(async (person) => {
      const ctx = await as(person)

      return { ctx, roles: await rolesOn(database, ctx.actor, projectId) }
    })
  )

  const signerFor = (role: SigningRole) =>
    students.find(({ roles }) => roles.includes(role))?.ctx

  if (
    !phases.every(({ roles }) =>
      roles.every((role) => signerFor(role) !== undefined)
    ) ||
    !(await isConfirmedSupervisor(database, {
      projectId,
      personId: lecturer.actor,
    }))
  ) {
    return undefined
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

  // Answers whether the phase is approved.
  async function hand({
    workbook,
    roles,
    records,
    limits = [],
    thesisOnly,
    submitted,
    approved,
  }: HandedPhase): Promise<boolean> {
    const at = { projectId, workbook }
    const now = workingDaysBefore(submitted, today)

    if (
      (await stateOf(workbook)) === "open" &&
      (await submissionsOf(workbook)).length === 0
    ) {
      const set = await limitsNow(database, projectId)

      for (const entry of limits) {
        if (set[entry.limit] === null) {
          await changeLimit({
            ctx: lecturer,
            input: { projectId, ...entry },
            now: workingDaysBefore(submitted + 1, today),
          })
        }
      }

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

      // Somebody changed an answer or a limit by hand.
      if (!(await view()).isComplete) {
        return false
      }

      for (const role of roles) {
        const { version, signOffs } = await view()

        if (
          signOffs.some(
            ({ key, date }) => key.split("-").includes(role) && !date
          )
        ) {
          await signPhase({
            ctx: signerFor(role)!,
            input: { ...at, role, version, comment: "" },
            now,
          })
        }
      }

      await submitPhase({ ctx: team, input: at, now })
    }

    const { waitingId } = await readPhase({ ctx: lecturer, input: at })

    // Only the submission the seed made. A later one is somebody's own.
    if (waitingId && (await submissionsOf(workbook)).length === 1) {
      const decision = {
        ctx: lecturer,
        input: { ...at, submissionId: waitingId },
        now: workingDaysBefore(approved, today),
      }

      await (thesisOnly
        ? openThesisOnly({
            ...decision,
            input: { ...decision.input, usedUp: [], ...thesisOnly },
          })
        : approvePhase(decision))
    }

    return (await stateOf(workbook)) === "approved"
  }

  for (const phase of phases) {
    if ((await stateOf(phase.workbook)) === undefined || !(await hand(phase))) {
      return undefined
    }
  }

  return {
    projectId,
    // Only while the phase is open and nobody answered its list.
    tickOnce: async (workbook, items) => {
      if ((await stateOf(workbook)) !== "open") {
        return
      }

      const answered = await database
        .select({ item: phaseReleases.item })
        .from(phaseReleases)
        .where(
          and(
            eq(phaseReleases.projectId, projectId),
            eq(phaseReleases.workbook, workbook)
          )
        )

      if (answered.length > 0) {
        return
      }

      for (const item of items) {
        await tickRelease({
          ctx: team,
          input: { projectId, workbook, item, isChecked: true },
          now: workingDaysBefore(1, today),
        })
      }
    },
  }
}
