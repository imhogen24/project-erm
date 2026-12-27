import { createFakeTransport } from "@imhogen/engine/email"
import { rolesOn } from "@imhogen/engine/permissions"
import { and, eq } from "drizzle-orm"

import type { Database } from "@/db"
import { phaseReleases, projectPhases } from "@/db/schema"
import { gateOf } from "@/lib/gates"
import { firstWorkbook, phaseAfter } from "@/lib/project-routes"
import { tickRelease } from "@/server/phases/sign-phase"
import { isStudentRole } from "@/server/projects/project-people"

import { seededNextReleases, type SeedPerson } from "./seed-data"
import { sampleProject, type IdOf } from "./seed-supervisors"

// Answers Yes to the release list of the second phase of one sample, while it is open and
// nobody answered it by hand.
export async function seedReleasesAfter(
  database: Database,
  idOf: IdOf,
  {
    requestId,
    releasedBy,
  }: { requestId: string; releasedBy: Pick<SeedPerson, "email"> }
): Promise<void> {
  const project = await sampleProject(database, requestId)

  if (!project || project.status !== "active") {
    return
  }

  const { serviceTrack, id: projectId } = project

  const { workbook } = phaseAfter(serviceTrack, firstWorkbook(serviceTrack))!
  const actor = await idOf(releasedBy.email)

  const [phase] = await database
    .select({ state: projectPhases.state })
    .from(projectPhases)
    .where(
      and(
        eq(projectPhases.projectId, projectId),
        eq(projectPhases.workbook, workbook)
      )
    )

  if (
    phase?.state !== "open" ||
    !(await rolesOn(database, actor, projectId)).some(isStudentRole)
  ) {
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

// The release list of a second phase that is ready but for one risk. Runs after the
// screens of that phase. A row somebody answered stays as it is, and so does a phase
// that is not open any more.
export async function seedNextReleases(
  database: Database,
  idOf: IdOf
): Promise<void> {
  for (const releases of seededNextReleases) {
    await seedReleasesAfter(database, idOf, releases)
  }
}
