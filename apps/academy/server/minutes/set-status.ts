import { writeAudit, type Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { and, eq } from "drizzle-orm"

import type { ItemStatus, SignOff } from "@/db/minutes-lists"
import { meetingMinutes, minutesItems } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import { textIn } from "@/lib/minutes/rows"
import { PENDING, SIGN_OFF, SIGNED_TABLE } from "@/lib/minutes/sign-off"
import { whyNotSignOff, whyNotStatus } from "@/lib/minutes/steps"

import { changeFinal, type OneMinutes } from "./change-final"
import { assertMay, rowNotThere, SetMeanwhileError } from "./minutes-errors"

// The two answers of finished minutes that go on changing. Each is picked from a list and
// saved at once. `seen` is the answer the person had before them: when somebody changed
// it meanwhile, the pick is refused and they are told what it is now.

type Picked<Answer> = OneMinutes & {
  rowId: string
  value: Answer
  seen: Answer
}

const logged = (
  transaction: Transaction,
  { projectId, actor, now }: { projectId: string; actor: string; now: Date },
  field: string,
  oldValue: string,
  newValue: string
) =>
  writeAudit(
    transaction,
    { recordId: null, projectId, actor, action: "updated", at: now },
    [{ field, oldValue, newValue }]
  )

// The status of a task or a parked topic, in any direction. Resolved keeps who and when.
export async function setItemStatus({
  ctx,
  input: { rowId, value, seen, ...input },
  now = new Date(),
}: {
  ctx: ActionContext
  input: Picked<ItemStatus>
  now?: Date
}): Promise<void> {
  await changeFinal({ ctx, input }, async (inside) => {
    const { transaction, actor, minutes, doer, standing } = inside

    const isThis = and(
      eq(minutesItems.minutesId, minutes.id),
      eq(minutesItems.id, rowId)
    )

    const [item] = await transaction
      .select()
      .from(minutesItems)
      .where(isThis)
      .for("update")

    // A decision has no status.
    if (!item || item.status === null) {
      throw rowNotThere()
    }

    assertMay(
      whyNotStatus(
        { state: minutes.state, standing, personId: item.personId },
        doer
      )
    )

    if (item.status === value) {
      return
    }

    if (item.status !== seen) {
      throw new SetMeanwhileError(item.status)
    }

    const isResolved = value === "Resolved"

    await transaction
      .update(minutesItems)
      .set({
        status: value,
        resolvedAt: isResolved ? now : null,
        resolvedBy: isResolved ? actor : null,
      })
      .where(isThis)

    await logged(
      transaction,
      { projectId: input.projectId, actor, now },
      `minutes.${minutes.id}.${rowId}.status`,
      item.status,
      value
    )
  })
}

// The supervisor's sign-off of a question, from when the minutes are final until they
// are approved. While they are a draft it is saved with the rest (sign-offs.ts).
export async function setSignOff({
  ctx,
  input: { rowId, value, seen, ...input },
  now = new Date(),
}: {
  ctx: ActionContext
  input: Picked<SignOff>
  now?: Date
}): Promise<void> {
  await changeFinal({ ctx, input }, async (inside) => {
    const { transaction, actor, minutes, doer, standing } = inside

    assertMay(whyNotSignOff({ ...minutes, standing }, doer))

    const isThere = tableOf(minutes.answers, SIGNED_TABLE).some(
      (row) => textIn(row, "id") === rowId
    )

    if (!isThere) {
      throw rowNotThere()
    }

    const has = minutes.signOffs[rowId]?.value ?? PENDING

    if (has === value) {
      return
    }

    if (has !== seen) {
      throw new SetMeanwhileError(has)
    }

    await transaction
      .update(meetingMinutes)
      .set({
        signOffs: {
          ...minutes.signOffs,
          [rowId]: { value, by: actor, at: now.toISOString() },
        },
      })
      .where(eq(meetingMinutes.id, minutes.id))

    await logged(
      transaction,
      { projectId: input.projectId, actor, now },
      `minutes.${minutes.id}.${rowId}.${SIGN_OFF}`,
      has,
      value
    )
  })
}
