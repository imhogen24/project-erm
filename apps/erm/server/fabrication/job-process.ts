import { eq } from "drizzle-orm"

import { projects, type JsonObject } from "@/db/schema"
import type { Transaction } from "@imhogen/engine/audit"

import { toolingChecklistValues } from "./tooling-checklist"

type Reader = Pick<Transaction, "select">

// Where a new D8.1 starts: `writer`, the Workshop Supervisor who started the
// shift's work order, as its Supervisor. 2.0 opens on one task, Pending
// (`startsWithRow`, `startsAs`).
export function jobProcessStart(writer?: string): JsonObject {
  return writer ? { supervisor: writer } : {}
}

// What D8.1 shows that the system fills: the project's name, and the day
// the Workshop Supervisor signed, as on D8.2.
export async function jobProcessValues(
  database: Reader,
  projectId: string,
  payload: JsonObject
): Promise<JsonObject> {
  const [project] = await database
    .select({ name: projects.name })
    .from(projects)
    .where(eq(projects.id, projectId))

  return {
    ...(project && { projectName: project.name }),
    ...toolingChecklistValues(payload),
  }
}
