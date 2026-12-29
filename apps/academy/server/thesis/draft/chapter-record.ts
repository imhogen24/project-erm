import type { Transaction } from "@imhogen/engine/audit"
import type { Reader } from "@imhogen/engine/permissions"
import type { ToolRecord } from "@imhogen/engine/records/record"
import { and, eq, ne } from "drizzle-orm"

import { toolRecords } from "@/db/schema"

const live = (projectId: string, toolId: string) =>
  and(
    eq(toolRecords.projectId, projectId),
    eq(toolRecords.toolId, toolId),
    ne(toolRecords.state, "void")
  )

type ChapterRecord = Pick<ToolRecord, "id" | "payload" | "updatedAt">

const columns = {
  id: toolRecords.id,
  payload: toolRecords.payload,
  updatedAt: toolRecords.updatedAt,
}

// The record of a chapter, or of any other screen, or none while nobody has written in it.
export async function chapterRecord(
  database: Reader,
  projectId: string,
  toolId: string
): Promise<ChapterRecord | undefined> {
  const [found] = await database
    .select(columns)
    .from(toolRecords)
    .where(live(projectId, toolId))

  return found
}

// The same, which nobody saves until the transaction ends.
export async function holdChapterRecord(
  transaction: Transaction,
  projectId: string,
  toolId: string
): Promise<ChapterRecord | undefined> {
  const [found] = await transaction
    .select(columns)
    .from(toolRecords)
    .where(live(projectId, toolId))
    .for("no key update")

  return found
}
