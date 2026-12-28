import { createFakeTransport } from "@imhogen/engine/email"
import { rolesOn } from "@imhogen/engine/permissions"
import { and, eq } from "drizzle-orm"

import type { Database } from "@/db"
import { phaseSubmissions } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import type { SigningRole } from "@/lib/phase-signers"
import { approvePhase } from "@/server/phases/decide-phase"
import { readPhase } from "@/server/phases/read-phase"
import { phasesOf } from "@/server/phases/read-phases"
import { signPhase, tickRelease } from "@/server/phases/sign-phase"
import { submitPhase } from "@/server/phases/submit-phase"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

import type { SeedPerson } from "./seed-data"
import { startScreens } from "./seed-reviews"
import { fillScreens } from "./seed-screens"
import { sampleProject, workingDaysBefore, type IdOf } from "./seed-supervisors"

// A phase of a sample project that goes through the app's own steps: filled in, its
// release list ticked, signed, submitted and approved, so many working days ago.
export type HandedPhase = {
  workbook: Workbook
  roles: SigningRole[]
  records: Parameters<typeof fillScreens>[1]["records"]
  submitted: number
  approved: number
}

// Hands in the phases of a sample project one after the other. Each step runs only on
// what the one before it left, so it is safe to run again and goes on where a seed
// stopped. It gives nothing once a phase was not approved, or where the project, its
// team or its supervisor is not as seeded.
export async function handPhases(
  database: Database,
  idOf: IdOf,
  {
    requestId,
    student,
    supervisor,
    phases,
  }: {
    requestId: string
    student: SeedPerson
    supervisor: SeedPerson
    phases: readonly HandedPhase[]
  }
) {
  const project = await sampleProject(database, requestId)

  if (project?.status !== "active" || project.serviceTrack !== "AC-PD") {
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

  const team = await as(student)
  const lecturer = await as(supervisor)
  const held = await rolesOn(database, team.actor, projectId)

  if (
    !phases.every(({ roles }) => roles.every((role) => held.includes(role))) ||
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

  async function hand({
    workbook,
    roles,
    records,
    submitted,
    approved,
  }: HandedPhase): Promise<boolean> {
    const at = { projectId, workbook }
    const now = workingDaysBefore(submitted, today)

    if (
      (await stateOf(workbook)) === "open" &&
      (await submissionsOf(workbook)).length === 0
    ) {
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

      if (!(await view()).isComplete) {
        return false
      }

      for (const role of roles) {
        const { version, signOffs } = await view()

        if (signOffs.some(({ key, date }) => key === role && !date)) {
          await signPhase({
            ctx: team,
            input: { ...at, role, version, comment: "" },
            now,
          })
        }
      }

      await submitPhase({ ctx: team, input: at, now })
    }

    const { waitingId } = await readPhase({ ctx: lecturer, input: at })

    // Only the submission the seed made. A later one is someone's own.
    if (waitingId && (await submissionsOf(workbook)).length === 1) {
      await approvePhase({
        ctx: lecturer,
        input: { ...at, submissionId: waitingId },
        now: workingDaysBefore(approved, today),
      })
    }

    return (await stateOf(workbook)) === "approved"
  }

  for (const phase of phases) {
    if ((await stateOf(phase.workbook)) === undefined || !(await hand(phase))) {
      return undefined
    }
  }

  return { projectId, team, lecturer, stateOf }
}
