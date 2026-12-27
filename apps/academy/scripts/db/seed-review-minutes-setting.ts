import { eq } from "drizzle-orm"

import type { Database } from "@/db"
import { projectDetails, workspaces } from "@/db/schema"
import { changeReviewMinutesSetting } from "@/server/limits/review-minutes-setting"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

import { sampleProject, type IdOf } from "./seed-supervisors"

const SLICER_PROJECT = "IGA-2026-009"

const SUPERVISOR_EMAIL = "visiting.lecturer@university.example"

const REASON = "Every review in this course needs written minutes."

// Switches on the review-minutes rule for "Slicer Team 2026" once, by Dr. Akosua
// Tetteh. Seeding twice changes nothing, and every other workspace stays off.
export async function seedReviewMinutesSetting(
  database: Database,
  idOf: IdOf
): Promise<void> {
  const project = await sampleProject(database, SLICER_PROJECT)

  if (project?.status !== "active") {
    return
  }

  const [found] = await database
    .select({
      requiresReviewMinutes: workspaces.requiresReviewMinutes,
      reviewMinutesChangedAt: workspaces.reviewMinutesChangedAt,
    })
    .from(projectDetails)
    .innerJoin(workspaces, eq(workspaces.id, projectDetails.workspaceId))
    .where(eq(projectDetails.projectId, project.id))

  if (!found || found.reviewMinutesChangedAt !== null) {
    return
  }

  const supervisor = await idOf(SUPERVISOR_EMAIL)

  if (
    !(await isConfirmedSupervisor(database, {
      projectId: project.id,
      personId: supervisor,
    }))
  ) {
    return
  }

  await changeReviewMinutesSetting({
    ctx: { database, actor: supervisor },
    input: { projectId: project.id, required: true, reason: REASON },
  })
}
