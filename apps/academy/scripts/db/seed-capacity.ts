import { createFakeTransport } from "@imhogen/engine/email"
import { rolesOn } from "@imhogen/engine/permissions"
import { and, eq } from "drizzle-orm"

import type { Database } from "@/db"
import { phaseReleases } from "@/db/schema"
import { gateOf } from "@/lib/gates"
import { CAPACITY_BASIS, TIME_STUDY } from "@/lib/tool-id"
import { phasesOf } from "@/server/phases/read-phases"
import { tickRelease } from "@/server/phases/sign-phase"
import { isStudentRole } from "@/server/projects/project-people"

import { sampleBasis, sampleStudy } from "./sample-capacity"
import { seededCharts } from "./seed-data"
import { fillScreens } from "./seed-screens"
import { sampleProject, type IdOf } from "./seed-supervisors"

// The stations and the time study of the project whose second phase seedCharts opened,
// with Yes to its release list and nobody signed. What is there already is left alone.
export async function seedCapacity(
  database: Database,
  idOf: IdOf
): Promise<void> {
  const { requestId, student, phase: workbook } = seededCharts
  const project = await sampleProject(database, requestId)

  if (project?.status !== "active" || project.serviceTrack !== "AC-PR-A") {
    return
  }

  const projectId = project.id

  const isOpen = (await phasesOf(database, projectId)).some(
    (phase) => phase.workbook === workbook && phase.state === "open"
  )

  const actor = await idOf(student.email)

  if (
    !isOpen ||
    !(await rolesOn(database, actor, projectId)).some(isStudentRole)
  ) {
    return
  }

  // The stations first, as the time study has a row for each.
  await fillScreens(
    database,
    {
      projectId,
      requestId,
      records: [
        { by: student, toolId: CAPACITY_BASIS, values: sampleBasis },
        { by: student, toolId: TIME_STUDY, values: sampleStudy },
      ],
    },
    idOf
  )

  const answered = await database
    .select({ item: phaseReleases.item })
    .from(phaseReleases)
    .where(
      and(
        eq(phaseReleases.projectId, projectId),
        eq(phaseReleases.workbook, workbook)
      )
    )

  for (const { id: item } of gateOf(workbook).releases) {
    if (!answered.some((each) => each.item === item)) {
      await tickRelease({
        // Seeding never sends a real email.
        ctx: { database, actor, transport: createFakeTransport() },
        input: { projectId, workbook, item, isChecked: true },
      })
    }
  }
}
