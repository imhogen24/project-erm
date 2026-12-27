import { createFakeTransport } from "@imhogen/engine/email"
import { rolesOn } from "@imhogen/engine/permissions"
import { and, eq, ne, notInArray } from "drizzle-orm"

import type { Database } from "@/db"
import { phaseReleases, toolRecords } from "@/db/schema"
import { gateOf } from "@/lib/gates"
import {
  CAPACITY_BASIS,
  CONSTRAINT_REPORT,
  TAKT_AND_TOC,
  TIME_STUDY,
} from "@/lib/tool-id"
import { registeredTools } from "@/lib/tools"
import { phasesOf } from "@/server/phases/read-phases"
import { tickRelease } from "@/server/phases/sign-phase"
import { isStudentRole } from "@/server/projects/project-people"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

import {
  sampleBasis,
  sampleConstraintReport,
  sampleStudy,
  sampleTaktAndToc,
} from "./sample-capacity"
import { seededCapacity } from "./seed-data"
import { passEarlier } from "./seed-research"
import { fillScreens } from "./seed-screens"
import { sampleProject, type IdOf } from "./seed-supervisors"

// The four screens of 03B on IGA-2026-020, with Yes to all five release rows and
// nobody signed. Runs after seedProjects, which opens its first phase. What is there
// already is left alone.
export async function seedCapacity(
  database: Database,
  idOf: IdOf
): Promise<void> {
  const {
    requestId,
    student,
    supervisor,
    phase: workbook,
    approvedDaysAgo,
  } = seededCapacity

  const project = await sampleProject(database, requestId)

  if (project?.status !== "active" || project.serviceTrack !== "AC-PR-A") {
    return
  }

  const projectId = project.id
  const actor = await idOf(student.email)
  const supervisorId = await idOf(supervisor.email)

  if (
    !(await rolesOn(database, actor, projectId)).some(isStudentRole) ||
    !(await isConfirmedSupervisor(database, {
      projectId,
      personId: supervisorId,
    }))
  ) {
    return
  }

  await passEarlier(database, projectId, supervisorId, {
    track: "AC-PR-A",
    phase: workbook,
    approvedDaysAgo,
  })

  const isOpen = (await phasesOf(database, projectId)).some(
    (phase) => phase.workbook === workbook && phase.state === "open"
  )

  if (!isOpen) {
    return
  }

  // Retire any record of a removed sample screen left in an already-seeded database.
  const knownIds = registeredTools.map(({ id }) => id)

  if (knownIds.length > 0) {
    await database
      .update(toolRecords)
      .set({ state: "void" })
      .where(
        and(
          eq(toolRecords.projectId, projectId),
          ne(toolRecords.state, "void"),
          notInArray(toolRecords.toolId, knownIds)
        )
      )
  }

  // In order: each screen reads the ones before it.
  await fillScreens(
    database,
    {
      projectId,
      requestId,
      records: [
        { by: student, toolId: CAPACITY_BASIS, values: sampleBasis },
        { by: student, toolId: TIME_STUDY, values: sampleStudy },
        {
          by: student,
          toolId: TAKT_AND_TOC,
          values: sampleTaktAndToc,
          drawings: [{ field: "evidenceCanvas", picture: "gemba-floor" }],
        },
        {
          by: student,
          toolId: CONSTRAINT_REPORT,
          values: sampleConstraintReport,
        },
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
