import { rolesOn } from "@imhogen/engine/permissions"
import { currentRecordId } from "@imhogen/engine/records/screen"

import type { Database } from "@/db"
import { phasesOf } from "@/server/phases/read-phases"
import { saveScreen } from "@/server/phases/save-screen"
import { isStudentRole } from "@/server/projects/project-people"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

import { seededCharts } from "./seed-data"
import { passEarlier } from "./seed-research"
import { sampleProject, type IdOf } from "./seed-supervisors"

// The project whose second phase holds the sample screen of charts, filled in, with
// nobody signed. Runs after seedProjects, which opens its first phase. What is there
// already is left alone.
export async function seedCharts(
  database: Database,
  idOf: IdOf
): Promise<void> {
  const { requestId, student, supervisor, phase, approvedDaysAgo, screen } =
    seededCharts

  const project = await sampleProject(database, requestId)

  if (project?.status !== "active" || project.serviceTrack !== "AC-PR-A") {
    return
  }

  const projectId = project.id
  const ctx = { database, actor: await idOf(student.email) }
  const supervisorId = await idOf(supervisor.email)

  // Someone may have changed the team or its supervisor by hand.
  if (
    !(await rolesOn(database, ctx.actor, projectId)).some(isStudentRole) ||
    !(await isConfirmedSupervisor(database, {
      projectId,
      personId: supervisorId,
    }))
  ) {
    return
  }

  await passEarlier(database, projectId, supervisorId, {
    track: "AC-PR-A",
    phase,
    approvedDaysAgo,
  })

  const stored = (await phasesOf(database, projectId)).find(
    ({ workbook }) => workbook === phase
  )

  if (
    stored?.state === "open" &&
    !(await currentRecordId(database, projectId, screen.toolId))
  ) {
    await saveScreen({ ctx, input: { projectId, ...screen } })
  }
}
