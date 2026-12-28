import { rolesOn, type Reader } from "@imhogen/engine/permissions"
import { eq } from "drizzle-orm"

import { projects, type ProjectPhase, type Role } from "@/db/schema"
import { notActiveRefusal, refusals } from "@/lib/screen-refusals"
import { notConfirmedYet } from "@/server/projects/project-errors"
import {
  helpsFromOutside,
  isStudentRole,
} from "@/server/projects/project-people"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"
import { isLeftOutChapter } from "@/server/thesis/left-out"

import { phaseOfTool } from "./read-phases"
import { whyScreenShut } from "./why-shut"

// Whoever holds one of these may comment without being asked for more. A supervisor
// must be confirmed first.
export const isCommenter = (held: readonly Role[]) =>
  held.some((role) => isStudentRole(role) || helpsFromOutside(role))

// A phase nobody comments in: it has not opened, or it is skipped.
export const isShutForComments = (
  phase: Pick<ProjectPhase, "state"> | undefined
) => !phase || phase.state === "skipped"

// Why a person on the project may not write or resolve a comment on a screen, in
// the words they see. The students, the confirmed supervisor, a co-supervisor and the
// association's mentor may, whatever state the phase is in, until it is skipped or the project is
// closed. Who can be mentioned is asked here too
// (packages/engine/src/comments/mentionable.ts). The inbox asks the same of many
// comments at once (server/inbox/mentions.ts).
export async function commentRefusal(
  database: Reader,
  actor: string,
  { projectId, toolId }: { projectId: string; toolId: string }
): Promise<string | undefined> {
  const held = await rolesOn(database, actor, projectId)

  if (!isCommenter(held)) {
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
    return notActiveRefusal(project?.status)
  }

  const phase = await phaseOfTool(database, projectId, toolId)

  if (isShutForComments(phase)) {
    return whyScreenShut(database, { projectId, toolId }, phase)
  }

  return (await isLeftOutChapter(database, { projectId, toolId }))
    ? refusals.chapterLeftOut
    : undefined
}
