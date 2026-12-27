import { writeAudit } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { eq } from "drizzle-orm"

import { meetingMinutes } from "@/db/schema"
import { formOf } from "@/lib/minutes/forms"

import { changeMinutes, minutesOf } from "./access"
import { notADraft, noSuchForm, notYoursToDelete } from "./minutes-errors"
import { auditedValues, withRows } from "./minutes-values"

// Deletes a draft for good: only whoever started it, or the leader. The audit log keeps
// what it held.
export async function deleteMinutes({
  ctx,
  input: { projectId, minutesId },
}: {
  ctx: ActionContext
  input: { projectId: string; minutesId: string }
}): Promise<void> {
  await changeMinutes({ ctx, projectId }, async (inside) => {
    const { transaction, actor, isLeader } = inside

    const minutes = await minutesOf(transaction, inside, minutesId, {
      hold: true,
    })

    if (minutes.state !== "draft") {
      throw notADraft()
    }

    if (minutes.createdBy !== actor && !isLeader) {
      throw notYoursToDelete()
    }

    const form = formOf(minutes.form)

    if (!form) {
      throw noSuchForm()
    }

    const held = auditedValues(form, await withRows(transaction, minutes))

    // Its attendance and its items go with it.
    await transaction
      .delete(meetingMinutes)
      .where(eq(meetingMinutes.id, minutes.id))
    await writeAudit(
      transaction,
      { recordId: null, projectId, actor, action: "updated" },
      [{ field: `minutes.${minutes.id}`, oldValue: held, newValue: null }]
    )
  })
}
