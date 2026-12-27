import { rolesOn } from "@imhogen/engine/permissions"
import { currentRecordId } from "@imhogen/engine/records/screen"

import type { Database } from "@/db"
import { gateOf } from "@/lib/gates"
import { explainTest } from "@/server/phases/explain-test"
import { phasesOf } from "@/server/phases/read-phases"
import { saveScreen } from "@/server/phases/save-screen"
import { tickRelease } from "@/server/phases/sign-phase"
import { explanationsOf } from "@/server/phases/test-explanations"
import { isStudentRole } from "@/server/projects/project-people"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

import { seededPrototype } from "./seed-data"
import { passEarlier } from "./seed-research"
import { sampleProject, type IdOf } from "./seed-supervisors"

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

  await passEarlier(database, projectId, supervisor, {
    track: "AC-PD",
    phase,
    approvedDaysAgo: seeded.approvedDaysAgo,
  })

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

  if (!(await currentRecordId(database, projectId, screen.toolId))) {
    await saveScreen({ ctx: student, input: { projectId, ...screen } })
  }

  for (const { id: item } of gateOf(phase).releases) {
    await tickRelease({ ctx: student, input: { ...at, item, isChecked: true } })
  }

  await explainTest({ ctx: student, input: { ...at, ...explained } })
}
