import type { ActionContext } from "@imhogen/engine/context"
import { EngineError } from "@imhogen/engine/errors"
import { and, count, eq, isNull } from "drizzle-orm"
import { z } from "zod"

import {
  closingPayments,
  voucherHistory,
  voucherUses,
  vouchers,
} from "@/db/schema"
import { closingFeeMessages, feeOf } from "@/lib/closing-payment"
import { dayOf } from "@/lib/project-calendar"
import {
  ranOutText,
  voucherCodeFields,
  voucherMessages,
  type VoucherCodeFields,
} from "@/lib/voucher-fields"
import { readCode, voucherState } from "@/lib/vouchers"
import { assertOwed } from "@/server/closing-fee/assert-owed"
import { recordEarlier } from "@/server/closing-fee/earlier-charges"
import { endOwnPayment } from "@/server/closing-fee/end-payment"
import {
  countedFor,
  mayStillPay,
  paymentOf,
} from "@/server/closing-fee/payment-rows"
import { settleFee } from "@/server/closing-fee/settle-fee"
import {
  currentProvider,
  type PaymentProvider,
} from "@/server/payments/provider"
import { notTheLeader, projectNotFound } from "@/server/projects/project-errors"
import { changeProject, openProject } from "@/server/projects/with-project"
import { invalidInput } from "@/server/workspaces/workspace-errors"

const refuse = (message: string) => new EngineError("INVALID_STATE", message)

// What is wrong with the code itself, so the dialog marks its field.
const wrongCode = (message: string) =>
  invalidInput(
    new z.ZodError([
      { code: "custom", path: ["code"], message, input: undefined },
    ])
  )

// Settles the closing fee of a project with the voucher of its department. Only the
// leader, while no money has counted towards the fee, so the provider is asked first about
// charges that are not finished. The project is locked first and then the voucher, so of
// two teams that take its last place at once the second waits and is refused. A payment
// the team had started ends here, and money that still arrives for it is paid too much.
export async function applyVoucher({
  ctx,
  input: { projectId, ...input },
  provider = currentProvider(),
  now = new Date(),
}: {
  ctx: ActionContext
  input: VoucherCodeFields & { projectId: string }
  provider?: PaymentProvider
  now?: Date
}): Promise<void> {
  const { database } = ctx
  const { isLeader } = await openProject({ ctx, input: { projectId } })

  if (!isLeader) {
    throw notTheLeader()
  }

  if (!provider) {
    throw projectNotFound()
  }

  const parsed = voucherCodeFields.safeParse(input)

  if (!parsed.success) {
    throw invalidInput(parsed.error)
  }

  await recordEarlier(
    { database, provider, now },
    { owner: { projectId }, refusal: closingFeeMessages.notChecked }
  )

  await changeProject(
    { ctx, projectId, leaderOnly: true, allows: mayStillPay },
    async ({ transaction, actor, project, details }) => {
      await assertOwed(transaction, project)

      const [voucher] = await transaction
        .select()
        .from(vouchers)
        .where(eq(vouchers.code, readCode(parsed.data.code)))
        .for("update")

      if (!voucher || voucher.groupId !== details.groupId) {
        throw wrongCode(voucherMessages.doesNotWork)
      }

      const [uses] = await transaction
        .select({ used: count() })
        .from(voucherUses)
        .where(
          and(
            eq(voucherUses.voucherId, voucher.id),
            isNull(voucherUses.takenBackAt)
          )
        )

      const state = voucherState({ ...voucher, used: uses!.used }, dayOf(now))

      if (state !== "active") {
        throw wrongCode(
          {
            stopped: voucherMessages.doesNotWork,
            expired: ranOutText(voucher.lastDay),
            used_up: voucherMessages.usedUp,
          }[state]
        )
      }

      const own = await paymentOf(transaction, projectId)

      if (own && (await countedFor(transaction, own.id)) > 0) {
        throw refuse(voucherMessages.partPaid)
      }

      if (own) {
        await endOwnPayment(transaction, {
          paymentId: own.id,
          projectId,
          actor,
          now,
        })
      }

      // Whatever the project had chosen, a voucher pays for this project alone.
      const [payment] = await transaction
        .insert(closingPayments)
        .values({
          projectId,
          bought: "project",
          amount: feeOf("project"),
          startedBy: actor,
          startedAt: now,
        })
        .returning({ id: closingPayments.id })

      await transaction.insert(voucherUses).values({
        projectId,
        voucherId: voucher.id,
        paymentId: payment!.id,
        usedBy: actor,
        usedAt: now,
      })
      await transaction.insert(voucherHistory).values({
        projectId,
        voucherId: voucher.id,
        actorId: actor,
        action: "used",
        createdAt: now,
      })
      await settleFee(transaction, {
        paymentId: payment!.id,
        how: "voucher",
        project,
        actor,
        now,
      })
    }
  )
}
