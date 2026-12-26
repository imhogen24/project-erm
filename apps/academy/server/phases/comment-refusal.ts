import { rolesOn, type Reader } from "@imhogen/engine/permissions"
import { eq } from "drizzle-orm"

import { projects } from "@/db/schema"
import { refusals } from "@/lib/screen-refusals"
import { notConfirmedYet } from "@/server/projects/project-errors"
import { isStudentRole } from "@/server/projects/project-people"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

import { phaseOfTool } from "./read-phases"
import { whyScreenShut } from "./why-shut"

// Why a person on the project may not write or resolve a comment on a screen, in
// the words they see. The students and the confirmed supervisor may, whatever
// state the phase is in, until it is skipped or the project is closed.
export async function commentRefusal(
  database: Reader,
  actor: string,
  { projectId, toolId }: { projectId: string; toolId: string }
): Promise<string | undefined> {
  const held = await rolesOn(database, actor, projectId)

  if (!held.some(isStudentRole)) {
    if (!held.includes("SUP")) {
      return "You can only read comments on this project."
    }

    if (
      !(await isConfirmedSupervisor(database, { projectId, personId: actor }))
    ) {
      return notConfirmedYet().message
    }
  }

  const [project] = await database
    .select({ status: projects.status })
    .from(projects)
    .where(eq(projects.id, projectId))

  if (project?.status !== "active") {
    return refusals.projectClosed
  }

  const phase = await phaseOfTool(database, projectId, toolId)

  return phase && phase.state !== "skipped"
    ? undefined
    : whyScreenShut(database, { projectId, toolId }, phase)
}
