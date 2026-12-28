import type { Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { EngineError } from "@imhogen/engine/errors"
import { rolesOn } from "@imhogen/engine/permissions"
import { eq } from "drizzle-orm"

import { closingPayments, projects, type ClosingPayment } from "@/db/schema"
import { refundMessages } from "@/lib/refunds"
import { lockProject, type Project } from "@/server/projects/with-project"
import { requireFinance } from "@/server/vouchers/read-vouchers"

export const refuse = (message: string) =>
  new EngineError("INVALID_STATE", message)

export type InFinance = {
  transaction: Transaction
  actor: string
  project: Project
  payment: ClosingPayment
}

// The gate for whoever gives money or a voucher back: IMHOGEN's finance staff, who hold
// no role on the project. Someone who does hold one is refused, as nobody decides about
// the money of their own project. It runs `change` with the project locked.
export async function changeAsFinance<Result>(
  {
    ctx: { database, actor },
    projectId,
    paymentId,
  }: { ctx: ActionContext; projectId: string; paymentId: string },
  change: (inside: InFinance) => Promise<Result>
): Promise<Result> {
  return database.transaction(async (transaction) => {
    await requireFinance(transaction, actor)
    await lockProject(transaction, projectId)

    if ((await rolesOn(transaction, actor, projectId)).length > 0) {
      throw new EngineError("FORBIDDEN", refundMessages.ownProject)
    }

    const [found] = await transaction
      .select({ project: projects, payment: closingPayments })
      .from(closingPayments)
      .innerJoin(projects, eq(projects.id, closingPayments.projectId))
      .where(eq(closingPayments.id, paymentId))

    return change({ transaction, actor, ...found! })
  })
}
