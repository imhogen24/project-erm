import type { Transaction } from "@imhogen/engine/audit"
import type { Reader } from "@imhogen/engine/permissions"
import type { ToolRecord } from "@imhogen/engine/records/record"
import { and, eq, ne } from "drizzle-orm"

import { toolRecords } from "@/db/schema"
import { saveScreen } from "@/server/phases/save-screen"

const live = (projectId: string, toolId: string) =>
  and(
    eq(toolRecords.projectId, projectId),
    eq(toolRecords.toolId, toolId),
    ne(toolRecords.state, "void")
  )

type ChapterRecord = Pick<ToolRecord, "id" | "payload">

const columns = { id: toolRecords.id, payload: toolRecords.payload }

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

// The chapter's record, or an empty one where nobody has written yet. A student who
// starts it at this moment is first, and theirs is taken.
export async function recordFor(
  transaction: Transaction,
  actor: string,
  at: { projectId: string; toolId: string }
) {
  try {
    await saveScreen({
      ctx: { database: transaction, actor },
      input: { ...at, values: {} },
    })
  } catch (error) {
    if (!(await holdChapterRecord(transaction, at.projectId, at.toolId))) {
      throw error
    }
  }

  return (await holdChapterRecord(transaction, at.projectId, at.toolId))!
}
