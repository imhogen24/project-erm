import { writeAudit } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { eq } from "drizzle-orm"

import { meetingMinutes } from "@/db/schema"
import { whyNotReady } from "@/lib/minutes/approval"
import { whyNotApprove } from "@/lib/minutes/steps"

import { changeFinal, type OneMinutes } from "./change-final"
import { assertMay } from "./minutes-errors"
import { minutesPeople, namesOf } from "./minutes-people"
import { valuesOf, withRows } from "./minutes-values"
import { clearToApprove, tellApproved } from "./tell-minutes"

// The supervisor's word that the minutes of a review or a defense are right. It is about
// the minutes only: it approves no phase, signs nothing and sends nothing back.
export async function approveMinutes({
  ctx,
  input,
  now = new Date(),
}: {
  ctx: ActionContext
  input: OneMinutes
  now?: Date
}): Promise<void> {
  await changeFinal({ ctx, input }, async (inside) => {
    const { transaction, actor, minutes, doer, standing } = inside

    assertMay(whyNotApprove({ ...minutes, standing }, doer))
    assertMay(whyNotReady(valuesOf(await withRows(transaction, minutes))))

    const names = await namesOf(transaction, [actor])

    await transaction
      .update(meetingMinutes)
      .set({
        state: "approved",
        approvedBy: actor,
        approvedAt: now,
        supervisorName: names.get(actor),
      })
      .where(eq(meetingMinutes.id, minutes.id))

    await clearToApprove(transaction, input.projectId, minutes.id)
    await tellApproved({
      ...inside,
      people: await minutesPeople(transaction, input.projectId),
    })
    await writeAudit(
      transaction,
      {
        recordId: null,
        projectId: input.projectId,
        actor,
        action: "transitioned",
        at: now,
      },
      [
        {
          field: `minutes.${minutes.id}.state`,
          oldValue: "finalized",
          newValue: "approved",
        },
      ]
    )
  })
}
