import type { ActionContext } from "@imhogen/engine/context"
import { EngineError } from "@imhogen/engine/errors"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import { markRead } from "@imhogen/engine/notifications/notifications"
import { commentPath } from "@imhogen/engine/notifications/raise"
import { rolesOn } from "@imhogen/engine/permissions"
import { and, eq, sql } from "drizzle-orm"

import {
  notifications,
  recordComments,
  settledMentions,
  toolRecords,
} from "@/db/schema"

import { mentions } from "./mentions"

const mentionNotThere = () =>
  new EngineError("NOT_FOUND", "This mention is not there.")

// Takes a mention, and every earlier one of its thread, out of the person's inbox, and
// marks the bell's line about it as read. One that came after the comment the page
// showed stays. Settling again changes nothing. A comment that does not mention the
// person, or on a project they are not on, is refused as if it did not exist.
export async function settleMention({
  ctx: { database, actor },
  input: { commentId },
}: {
  ctx: ActionContext
  input: { commentId: string }
}): Promise<void> {
  if (!isUuid(commentId)) {
    throw mentionNotThere()
  }

  await database.transaction(async (transaction) => {
    const [comment] = await transaction
      .select({
        id: recordComments.id,
        parentId: recordComments.parentId,
        projectId: recordComments.projectId,
        recordId: recordComments.recordId,
        toolId: toolRecords.toolId,
      })
      .from(recordComments)
      .innerJoin(toolRecords, eq(toolRecords.id, recordComments.recordId))
      .where(and(eq(recordComments.id, commentId), mentions(actor)))

    if (
      !comment ||
      (await rolesOn(transaction, actor, comment.projectId)).length === 0
    ) {
      throw mentionNotThere()
    }

    const { id, parentId, projectId, recordId, toolId } = comment

    await transaction
      .insert(settledMentions)
      .values({
        personId: actor,
        threadId: parentId ?? id,
        // The database's own time, which is more exact than one that was read.
        coveredAt: sql`(SELECT created_at FROM record_comments WHERE id = ${id})`,
      })
      .onConflictDoUpdate({
        target: [settledMentions.personId, settledMentions.threadId],
        // Done on an older page never uncovers a later mention.
        set: {
          coveredAt: sql`GREATEST(${settledMentions.coveredAt}, excluded.covered_at)`,
        },
      })

    const lines = await transaction
      .select({ id: notifications.id })
      .from(notifications)
      .where(
        and(
          eq(notifications.personId, actor),
          eq(notifications.kind, "mentioned"),
          eq(notifications.recordId, recordId),
          eq(
            notifications.path,
            commentPath({ id: recordId, projectId, toolId }, id)
          )
        )
      )

    await markRead(
      transaction,
      actor,
      lines.map((line) => line.id)
    )
  })
}
