import { roleAllows, rolesOn, type Reader } from "@imhogen/engine/permissions"
import { eq } from "drizzle-orm"

import { projects } from "@/db/schema"
import { notActiveRefusal, refusals } from "@/lib/screen-refusals"
import { isLeftOutChapter } from "@/server/thesis/left-out"

import { phaseOfTool } from "./read-phases"
import { whyScreenShut } from "./why-shut"

type Screen = { projectId: string; toolId: string }

// Why someone who fills in screens may not save on this one or upload to it now,
// in the words they see. Undefined when they may, and for anyone who may never
// write it: the engine refuses them, so they learn nothing about the project.
// With `hold`, the project and the phase stay as they are until the caller's
// transaction ends. The project is held first, as in with-project.ts.
export async function writeRefusal(
  database: Reader,
  actor: string,
  { projectId, toolId }: Screen,
  { hold = false }: { hold?: boolean } = {}
): Promise<string | undefined> {
  const held = await rolesOn(database, actor, projectId)

  if (!roleAllows(held, toolId, "write")) {
    return undefined
  }

  const query = database
    .select({ status: projects.status })
    .from(projects)
    .where(eq(projects.id, projectId))

  const [project] = await (hold ? query.for("key share") : query)

  if (project?.status !== "active") {
    return notActiveRefusal(project?.status)
  }

  const phase = await phaseOfTool(database, projectId, toolId, { hold })

  if (phase?.state !== "open") {
    return whyScreenShut(database, { projectId, toolId }, phase)
  }

  return (await isLeftOutChapter(database, { projectId, toolId }))
    ? refusals.chapterLeftOut
    : undefined
}
