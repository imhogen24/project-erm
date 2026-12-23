import { and, desc, eq } from "drizzle-orm"

import type { Database } from "../db"
import { auditLog, type RecordState } from "../db/schema"

// Why the record was last sent back, while it is still the draft that came
// back: once it is submitted again, the reason has been dealt with.
export async function sentBackReason(
  database: Pick<Database, "select">,
  record: { id: string; state: RecordState }
): Promise<string | null> {
  if (record.state !== "draft") {
    return null
  }

  const [line] = await database
    .select({ reason: auditLog.reason, newValue: auditLog.newValue })
    .from(auditLog)
    .where(
      and(
        eq(auditLog.recordId, record.id),
        eq(auditLog.action, "transitioned"),
        eq(auditLog.field, "state")
      )
    )
    .orderBy(desc(auditLog.createdAt))
    .limit(1)

  return line?.newValue === "draft" && line.reason ? line.reason : null
}
