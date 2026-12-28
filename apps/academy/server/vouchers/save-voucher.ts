import type { ActionContext } from "@imhogen/engine/context"
import type { Transaction } from "@imhogen/engine/db"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import { and, asc, eq } from "drizzle-orm"
import { z } from "zod"

import {
  supervisorGroups,
  voucherHistory,
  vouchers,
  type Voucher,
} from "@/db/schema"
import { dayOf } from "@/lib/project-calendar"
import {
  changeLastDayFields,
  stopVoucherFields,
  voucherFields,
  voucherMessages,
  type ChangeLastDayFields,
  type StopVoucherFields,
  type VoucherFields,
} from "@/lib/voucher-fields"
import { voucherAmount } from "@/lib/vouchers"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { makeCode as makeRandomCode } from "./make-code"
import { requireFinance } from "./read-vouchers"
import {
  alreadyStopped,
  createdOtherwise,
  voucherNotFound,
} from "./voucher-errors"

// Two of 31^12 codes being the same is close to impossible. If it happens another is
// made, but not for ever.
const MOST_TRIES = 5

function checked<Out>(
  parsed: { success: true; data: Out } | { success: false; error: z.ZodError }
): Out {
  if (!parsed.success) {
    throw invalidInput(parsed.error)
  }

  return parsed.data
}

const notADepartment = (groupId: string) =>
  invalidInput(
    new z.ZodError([
      {
        code: "custom",
        path: ["groupId"],
        message: voucherMessages.department,
        input: groupId,
      },
    ])
  )

// Creates a voucher with a new code and its first line of history. Sent twice by one
// dialog, even at the same moment, it makes one and answers with it both times.
export async function createVoucher({
  ctx: { database, actor },
  input,
  now = new Date(),
  makeCode = makeRandomCode,
}: {
  ctx: ActionContext
  input: VoucherFields & { dialogId: string }
  now?: Date
  // Only the seed and a test choose the code.
  makeCode?: () => string
}): Promise<{ id: string }> {
  await requireFinance(database, actor)

  const { dialogId, ...fields } = checked(
    voucherFields(() => dayOf(now))
      .extend({ dialogId: z.uuid() })
      .safeParse(input)
  )

  return database.transaction(async (transaction) => {
    const [group] = await transaction
      .select({ id: supervisorGroups.id })
      .from(supervisorGroups)
      .where(
        and(
          eq(supervisorGroups.id, fields.groupId),
          eq(supervisorGroups.kind, "department")
        )
      )

    if (!group) {
      throw notADepartment(fields.groupId)
    }

    const values = {
      ...fields,
      dialogId,
      amountPesewas: voucherAmount(fields.teams)!,
      createdBy: actor,
      createdAt: now,
    }

    for (let tries = 0; tries < MOST_TRIES; tries++) {
      // Left out when the dialog's ID, or the code, is there already.
      const [added] = await transaction
        .insert(vouchers)
        .values({ ...values, code: makeCode() })
        .onConflictDoNothing()
        .returning({ id: vouchers.id })

      if (added) {
        await transaction.insert(voucherHistory).values({
          voucherId: added.id,
          actorId: actor,
          action: "created",
          createdAt: now,
        })

        return added
      }

      const [made] = await transaction
        .select()
        .from(vouchers)
        .where(eq(vouchers.dialogId, dialogId))

      if (made) {
        return sameVoucher(
          { ...made, lastDay: await firstLastDayOf(transaction, made) },
          { ...fields, createdBy: actor }
        )
      }
    }

    throw new Error("No free voucher code was found.")
  })
}

// The last day a voucher was created with. Somebody may have moved it since.
async function firstLastDayOf(
  transaction: Transaction,
  { id, lastDay }: Pick<Voucher, "id" | "lastDay">
): Promise<string> {
  const [first] = await transaction
    .select({ lastDay: voucherHistory.oldLastDay })
    .from(voucherHistory)
    .where(
      and(
        eq(voucherHistory.voucherId, id),
        eq(voucherHistory.action, "last_day_changed")
      )
    )
    .orderBy(asc(voucherHistory.createdAt), asc(voucherHistory.id))
    .limit(1)

  return first?.lastDay ?? lastDay
}

// After a lost connection somebody may change an answer and press Create again. The
// first voucher is not what they typed, so it is not opened as if it were.
function sameVoucher(
  made: Voucher,
  typed: Pick<
    Voucher,
    | "groupId"
    | "teams"
    | "paymentReference"
    | "paidOn"
    | "lastDay"
    | "createdBy"
  >
) {
  const isSame =
    made.groupId === typed.groupId &&
    made.teams === typed.teams &&
    made.paymentReference === typed.paymentReference &&
    made.paidOn === typed.paidOn &&
    made.lastDay === typed.lastDay &&
    made.createdBy === typed.createdBy

  if (!isSame) {
    throw createdOtherwise()
  }

  return { id: made.id }
}

// The voucher, held until the change is saved, so two people never change it at once.
async function lockVoucher(transaction: Transaction, voucherId: string) {
  if (!isUuid(voucherId)) {
    throw voucherNotFound()
  }

  const [voucher] = await transaction
    .select()
    .from(vouchers)
    .where(eq(vouchers.id, voucherId))
    .for("update")

  if (!voucher) {
    throw voucherNotFound()
  }

  if (voucher.stoppedAt) {
    throw alreadyStopped()
  }

  return voucher
}

// Moves the last day, also of an expired voucher, which is then active again. The same
// day again changes nothing and leaves no line.
export async function changeLastDay({
  ctx: { database, actor },
  input: { voucherId, ...input },
  now = new Date(),
}: {
  ctx: ActionContext
  input: ChangeLastDayFields & { voucherId: string }
  now?: Date
}): Promise<void> {
  await requireFinance(database, actor)

  await database.transaction(async (transaction) => {
    const { id, lastDay: oldLastDay } = await lockVoucher(
      transaction,
      voucherId
    )

    const { lastDay } = checked(
      changeLastDayFields(() => dayOf(now)).safeParse(input)
    )

    if (lastDay === oldLastDay) {
      return
    }

    await transaction
      .update(vouchers)
      .set({ lastDay })
      .where(eq(vouchers.id, id))

    await transaction.insert(voucherHistory).values({
      oldLastDay,
      voucherId: id,
      actorId: actor,
      action: "last_day_changed",
      newLastDay: lastDay,
      createdAt: now,
    })
  })
}

// Stops a voucher for good: no more teams can use its code.
export async function stopVoucher({
  ctx: { database, actor },
  input: { voucherId, ...input },
  now = new Date(),
}: {
  ctx: ActionContext
  input: StopVoucherFields & { voucherId: string }
  now?: Date
}): Promise<void> {
  await requireFinance(database, actor)

  await database.transaction(async (transaction) => {
    const { id } = await lockVoucher(transaction, voucherId)
    const { reason } = checked(stopVoucherFields.safeParse(input))

    await transaction
      .update(vouchers)
      .set({ stoppedBy: actor, stoppedAt: now, stopReason: reason })
      .where(eq(vouchers.id, id))

    await transaction.insert(voucherHistory).values({
      reason,
      voucherId: id,
      actorId: actor,
      action: "stopped",
      createdAt: now,
    })
  })
}
