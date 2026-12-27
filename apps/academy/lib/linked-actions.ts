"use server"

import type { ProjectForm } from "@/lib/project-fields"
import { projectPath } from "@/lib/project-paths"
import { runChange, type SaveResult } from "@/lib/run-change"
import { startLinked } from "@/server/linked/start-linked"

// Starts a project from a result of another one. What the result carries is worked out
// on the server; only what the form asks is passed on.
export async function startLinkedAction(
  sourceId: string,
  resultId: string,
  form: ProjectForm,
  students: string[]
): Promise<SaveResult> {
  return runChange(async (ctx) => {
    const { projectId } = await startLinked({
      ctx,
      input: { projectId: sourceId, resultId, form, students },
    })

    return { path: projectPath(projectId) }
  })
}
