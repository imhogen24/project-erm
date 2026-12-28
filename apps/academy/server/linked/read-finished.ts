import type { ActionContext } from "@imhogen/engine/context"
import { rolesOn } from "@imhogen/engine/permissions"

import { layoutStateOf, type FinishedView } from "@/lib/finished-machine"
import { projectPath } from "@/lib/project-paths"
import { projectNotFound } from "@/server/projects/project-errors"
import { openProject } from "@/server/projects/with-project"

import { finishedMachinesOf } from "./finished-machines"
import { layoutWorkOf } from "./layout-work"

// What one finished machine sent back, for whoever is on the process project. Of the
// machine's own project they learn only this. It is refused as if it was not there for a
// result that sent nothing.
export async function readFinished({
  ctx,
  input: { projectId, resultId },
}: {
  ctx: ActionContext
  input: { projectId: string; resultId: string }
}): Promise<FinishedView> {
  const { project: source } = await openProject({ ctx, input: { projectId } })
  const { database, actor } = ctx

  const machine = (await finishedMachinesOf(database, source)).find(
    ({ id }) => id === resultId
  )

  if (!machine) {
    throw projectNotFound()
  }

  const { id, title, code } = machine.project
  const mayOpen = (await rolesOn(database, actor, id)).length > 0

  return {
    ...machine,
    project: { title, code, ...(mayOpen && { path: projectPath(id) }) },
    layoutState: layoutStateOf(
      machine,
      await layoutWorkOf(database, source.id)
    ),
  }
}
