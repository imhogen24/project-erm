import type { JsonObject } from "@imhogen/engine/db/schema"
import type { Reader } from "@imhogen/engine/permissions"
import { pickedFrom } from "@imhogen/engine/records/project-reads"

import type { Workbook } from "@/db/workbook-list"
import { nothingAround, readsAround, type Around } from "@/lib/around"
import type { LimitsNow } from "@/lib/project-limits"
import { limitsOfWorkbook } from "@/server/limits/limits-of-phase"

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
        await limitsOfWorkbook(database, { projectId, workbook }),
        (tool) => pickedFrom(database, projectId, tool)
      )
    : nothingAround
