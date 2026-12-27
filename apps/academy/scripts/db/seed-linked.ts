import { createFakeTransport } from "@imhogen/engine/email"
import { rolesOn } from "@imhogen/engine/permissions"
import { currentRecordId } from "@imhogen/engine/records/screen"
import { and, eq } from "drizzle-orm"

import type { Database } from "@/db"
import { phaseSubmissions } from "@/db/schema"
import { EQUIPMENT_LIST } from "@/lib/tool-id"
import { movePhase, openPhase } from "@/server/phases/change-phases"
import { approvePhase } from "@/server/phases/decide-phase"
import { readPhase } from "@/server/phases/read-phase"
import { phasesOf } from "@/server/phases/read-phases"
import { saveScreen } from "@/server/phases/save-screen"
import { signPhase } from "@/server/phases/sign-phase"
import { submitPhase } from "@/server/phases/submit-phase"
import { lockProject } from "@/server/projects/with-project"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

import { seededLine } from "./seed-data"
import { sampleEquipment } from "./seed-equipment"
import { startScreens } from "./seed-reviews"
import { sampleProject, workingDaysBefore, type IdOf } from "./seed-supervisors"

// How many working days before the first seed each step was. The calendar was agreed
// before them.
const DAYS_AGO = { firstApproved: 6, submitted: 3, approved: 1 } as const

// The flour line whose list of equipment is approved, so that its three custom machines
// can start linked projects. Runs after seedProjects, which opens its first phase, P3.
// That one has no screens yet, so it is approved without a submission. Each step runs
// only on what the one before it left.
export async function seedLinked(
  database: Database,
  idOf: IdOf
): Promise<void> {
  const { requestId, leader, analyst, supervisor } = seededLine
  const project = await sampleProject(database, requestId)

  if (!project || project.status !== "active") {
    return
  }

  const projectId = project.id
  const today = new Date()
  const list = { projectId, workbook: "03D" as const }

  // Seeding never sends a real email.
  const as = async ({ email }: { email: string }) => ({
    database,
    actor: await idOf(email),
    transport: createFakeTransport(),
  })

  const leads = await as(leader)
  const analyses = await as(analyst)
  const supervises = await as(supervisor)

  const held = [
    ...(await rolesOn(database, leads.actor, projectId)),
    ...(await rolesOn(database, analyses.actor, projectId)),
  ]

  const stateOf = async (workbook: "03C" | "03D") =>
    (await phasesOf(database, projectId)).find(
      (phase) => phase.workbook === workbook
    )?.state

  // Someone may have changed the team, its supervisor or the work by hand.
  if (
    !["PL", "DE", "AN"].every((role) => held.some((each) => each === role)) ||
    !(await isConfirmedSupervisor(database, {
      projectId,
      personId: supervises.actor,
    }))
  ) {
    return
  }

  if ((await stateOf("03C")) === "open" && !(await stateOf("03D"))) {
    const now = workingDaysBefore(DAYS_AGO.firstApproved, today)

    await database.transaction(async (transaction) => {
      await lockProject(transaction, projectId)

      const inside = { transaction, actor: supervises.actor, projectId }

      await movePhase(inside, {
        workbook: "03C",
        from: "open",
        to: "approved",
        now,
      })
      await openPhase(inside, { workbook: "03D", now })
    })
  }

  const submissions = () =>
    database
      .select()
      .from(phaseSubmissions)
      .where(
        and(
          eq(phaseSubmissions.projectId, projectId),
          eq(phaseSubmissions.workbook, "03D")
        )
      )

  if ((await stateOf("03D")) === "open" && (await submissions()).length === 0) {
    const now = workingDaysBefore(DAYS_AGO.submitted, today)

    if (!(await currentRecordId(database, projectId, EQUIPMENT_LIST))) {
      await saveScreen({
        ctx: leads,
        input: { projectId, toolId: EQUIPMENT_LIST, values: sampleEquipment },
      })
    }

    for (const [ctx, role] of [
      [leads, "PL"],
      [leads, "DE"],
      [analyses, "AN"],
    ] as const) {
      const { version, signOffs, isComplete } = await readPhase({
        ctx,
        input: list,
      })

      // Someone changed an answer by hand.
      if (!isComplete) {
        return
      }

      if (!signOffs.some((row) => row.key === role && row.date)) {
        await signPhase({
          ctx,
          input: { ...list, role, version, comment: "" },
          now,
        })
      }
    }

    await startScreens(database, list, DAYS_AGO.submitted, today)
    await submitPhase({ ctx: leads, input: list, now })
  }

  const all = await submissions()
  const [waiting] = all.filter(({ decision }) => decision === null)

  if (all.length === 1 && waiting && (await stateOf("03D")) === "in_review") {
    await approvePhase({
      ctx: supervises,
      input: { ...list, submissionId: waiting.id },
      now: workingDaysBefore(DAYS_AGO.approved, today),
    })
  }
}
