import type { Transaction } from "@imhogen/engine/audit"
import type { ToolRecord } from "@imhogen/engine/records/record"

import { limitsNow } from "@/server/limits/read-limits"
import { wrongAnswers } from "@/server/phases/phase-work"

import { offeredTo } from "./offered-work"

// How many answers of a chapter are missing or wrong, counted as its phase does. A
// chapter reads no other screen of its phase.
export async function wrongInChapter(
  transaction: Transaction,
  record: ToolRecord
): Promise<number> {
  const { projectId, toolId, payload } = record

  return wrongAnswers(transaction, record, {
    records: { [toolId]: payload },
    limits: await limitsNow(transaction, projectId),
    offered: await offeredTo(transaction, projectId, toolId),
  })
}
