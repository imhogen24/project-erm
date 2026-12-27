import type { Transaction } from "@imhogen/engine/audit"
import { eq } from "drizzle-orm"

import { projects } from "@/db/schema"

import { clearTakenBack } from "./tell-thesis"

// Called as a chapter is saved, with its project and phase held: once it no longer is
// what was handed over, nobody waits for it.
export async function chapterEdited(
  transaction: Transaction,
  { projectId, toolId }: { projectId: string; toolId: string }
): Promise<void> {
  const [project] = await transaction
    .select({ id: projects.id, serviceTrack: projects.serviceTrack })
    .from(projects)
    .where(eq(projects.id, projectId))

  if (project) {
    await clearTakenBack(transaction, project, toolId)
  }
}
