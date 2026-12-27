import type { JsonObject } from "@imhogen/engine/db/schema"
import type { Reader } from "@imhogen/engine/permissions"
import { pickedFrom } from "@imhogen/engine/records/project-reads"
import { and, desc, eq } from "drizzle-orm"

import { phaseSubmissions, projectPhases } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { nothingAround, readsAround, type Around } from "@/lib/around"
import { limitsFrom, type LimitsNow } from "@/lib/project-limits"
import { limitsNow } from "@/server/limits/read-limits"

// What a screen reads beside its own answers (lib/around.ts), from the answers `read`
// gives of each other screen.
export async function aroundFrom(
  toolId: string,
  limits: LimitsNow,
  read: (toolId: string) => Promise<JsonObject | undefined>
): Promise<Around> {
  const records: Record<string, JsonObject | undefined> = {}

  for (const each of readsAround.get(toolId) ?? []) {
    records[each] = await read(each)
  }

  return { records, limits }
}

// The limits a phase is judged by: those of now while it is worked on or in review, and
// once it is approved those kept with its approval, whatever the supervisor changes
// later. When a version is put back, its own approval is the latest again.
export async function limitsOfPhase(
  database: Reader,
  { projectId, workbook }: { projectId: string; workbook: Workbook }
): Promise<LimitsNow> {
  const [approval] = await database
    .select({ limits: phaseSubmissions.limitValues })
    .from(projectPhases)
    .innerJoin(
      phaseSubmissions,
      and(
        eq(phaseSubmissions.projectId, projectPhases.projectId),
        eq(phaseSubmissions.workbook, projectPhases.workbook),
        eq(phaseSubmissions.decision, "approved")
      )
    )
    .where(
      and(
        eq(projectPhases.projectId, projectId),
        eq(projectPhases.workbook, workbook),
        eq(projectPhases.state, "approved")
      )
    )
    .orderBy(
      desc(phaseSubmissions.decidedAt),
      desc(phaseSubmissions.submittedAt),
      desc(phaseSubmissions.id)
    )
    .limit(1)

  return approval ? limitsFrom(approval.limits) : limitsNow(database, projectId)
}

// The same for a screen as it is now. One that reads nothing beside itself costs no
// read.
export const readAround = async (
  database: Reader,
  {
    projectId,
    workbook,
    toolId,
  }: { projectId: string; workbook: Workbook; toolId: string }
): Promise<Around> =>
  readsAround.has(toolId)
    ? aroundFrom(
        toolId,
        await limitsOfPhase(database, { projectId, workbook }),
        (tool) => pickedFrom(database, projectId, tool)
      )
    : nothingAround
