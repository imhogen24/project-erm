import type { ActionContext } from "@imhogen/engine/context"
import { EngineError } from "@imhogen/engine/errors"

import { closingPayments } from "@/db/schema"
import { closingFeeMessages, feeOf } from "@/lib/closing-payment"
import { linkOf } from "@/server/linked/links"
import {
  currentProvider,
  type PaymentProvider,
} from "@/server/payments/provider"
import { notTheLeader, projectNotFound } from "@/server/projects/project-errors"
import {
  lockProject,
  openLocked,
  openProject,
} from "@/server/projects/with-project"

import { assertOwed } from "./assert-owed"
import { recordEarlier } from "./earlier-charges"
import { endOwnPayment } from "./end-payment"
import { paidDesignOf } from "./paid-design"
import { mayStillPay, paymentOf } from "./payment-rows"
import { settleFee } from "./settle-fee"

const refuse = (message: string) => new EngineError("INVALID_STATE", message)

// Settles the closing fee of a design project with the GHS 320 its research project paid.
// Only the leader of the design. The research project is locked first and then the design,
// as when a linked project starts, so of two designs that want the one place the second
// waits and is refused. A payment the design's own team had started ends here.
export async function takePaidDesign({
  ctx,
  input: { projectId },
  provider = currentProvider(),
  now = new Date(),
}: {
  ctx: ActionContext
  input: { projectId: string }
  provider?: PaymentProvider
  now?: Date
}): Promise<void> {
  const { database, actor } = ctx
  const { isLeader } = await openProject({ ctx, input: { projectId } })

  if (!isLeader) {
    throw notTheLeader()
  }

  if (!provider) {
    throw projectNotFound()
  }

  // A link never changes, so it can be read before the locks.
  const link = await linkOf(database, projectId)

  if (!link) {
    throw refuse(closingFeeMessages.noPaidDesign)
  }

  // Money the team paid on a page nobody came back from is counted first.
  await recordEarlier(
    { database, provider, now },
    { owner: { projectId }, refusal: closingFeeMessages.notChecked }
  )

  await database.transaction(async (transaction) => {
    await lockProject(transaction, link.sourceProjectId)
    await lockProject(transaction, projectId)

    const { project } = await openLocked(transaction, {
      actor,
      projectId,
      leaderOnly: true,
      allows: mayStillPay,
    })

    await assertOwed(transaction, project)

    const design = await paidDesignOf(transaction, project)

    if (!design?.paymentId || design.refused !== undefined) {
      throw refuse(design?.refused ?? closingFeeMessages.noPaidDesign)
    }

    const own = await paymentOf(transaction, projectId)

    if (own) {
      await endOwnPayment(transaction, {
        paymentId: own.id,
        projectId,
        actor,
        now,
      })
    }

    const [covered] = await transaction
      .insert(closingPayments)
      .values({
        projectId,
        bought: "project",
        amount: feeOf("project"),
        coveredBy: design.paymentId,
        startedBy: actor,
        startedAt: now,
      })
      .returning({ id: closingPayments.id })

    await settleFee(transaction, {
      paymentId: covered!.id,
      how: "covered",
      project,
      actor,
      now,
    })
  })
}
