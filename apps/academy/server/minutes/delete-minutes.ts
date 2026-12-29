import { writeAudit } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { eq } from "drizzle-orm"

import { meetingMinutes, type MeetingMinutes } from "@/db/schema"
import { formOf } from "@/lib/minutes/forms"

import { changeMinutes, minutesOf, type InMinutes } from "./access"
import { NoDraftError, notYoursToDelete } from "./minutes-errors"
import { auditedValues, withRows } from "./minutes-values"

// Deletes a draft that is held, inside a transaction that is open already. Its attendance
// and its items go with it, and the audit log keeps what it held.
export async function deleteDraft(
  { transaction, actor, project }: InMinutes,
  minutes: MeetingMinutes
): Promise<void> {
  const held = auditedValues(
    formOf(minutes.form),
    await withRows(transaction, minutes)
  )

  await transaction
    .delete(meetingMinutes)
    .where(eq(meetingMinutes.id, minutes.id))
  await writeAudit(
    transaction,
    { recordId: null, projectId: project.id, actor, action: "updated" },
    [{ field: `minutes.${minutes.id}`, oldValue: held, newValue: null }]
  )
}

// Deletes a draft for good: only whoever started it, or the leader.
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
      throw new NoDraftError()
    }

    if (minutes.createdBy !== actor && !isLeader) {
      throw notYoursToDelete()
    }

    await deleteDraft(inside, minutes)
  })
}
