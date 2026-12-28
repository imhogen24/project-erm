import type { Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { EngineError } from "@imhogen/engine/errors"
import { rolesOn } from "@imhogen/engine/permissions"
import { and, eq } from "drizzle-orm"

import {
  closingPayments,
  projects,
  workspaceMembers,
  type ClosingPayment,
  type Workspace,
} from "@/db/schema"
import { refundMessages } from "@/lib/refunds"
import {
  isOfPlan,
  lockWorkspace,
  type PaymentOwner,
  type PlanPayment,
} from "@/server/closing-fee/payment-owner"
import { lockProject, type Project } from "@/server/projects/with-project"
import { requireFinance } from "@/server/vouchers/read-vouchers"
import { voucherNotFound } from "@/server/vouchers/voucher-errors"

export const refuse = (message: string) =>
  new EngineError("INVALID_STATE", message)

export type InFinance = {
  transaction: Transaction
  actor: string
  project: Project
  payment: ClosingPayment
}

export type InWorkspaceFinance = {
  transaction: Transaction
  actor: string
  workspace: Workspace
  payment: PlanPayment
}

export type FinanceTarget =
  | { kind: "project"; project: Project }
  | { kind: "workspace"; workspace: Workspace }

export type InOwnerFinance = {
  transaction: Transaction
  actor: string
  owner: PaymentOwner
  target: FinanceTarget
  payment: ClosingPayment
}

// The gate for whoever gives money or a voucher back on a project: IMHOGEN's finance
// staff, who hold no role on the project. Runs `change` with the project locked.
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

// The gate for whoever gives money back on a workspace's plan: IMHOGEN's finance staff,
// who are not a member of the workspace. Runs `change` with the workspace locked.
export async function changeWorkspaceAsFinance<Result>(
  {
    ctx: { database, actor },
    workspaceId,
    paymentId,
  }: { ctx: ActionContext; workspaceId: string; paymentId: string },
  change: (inside: InWorkspaceFinance) => Promise<Result>
): Promise<Result> {
  return database.transaction(async (transaction) => {
    await requireFinance(transaction, actor)
    const workspace = await lockWorkspace(transaction, workspaceId)

    const member = await transaction
      .select({ personId: workspaceMembers.personId })
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, workspaceId),
          eq(workspaceMembers.personId, actor)
        )
      )
      .limit(1)

    if (member.length > 0) {
      throw new EngineError("FORBIDDEN", refundMessages.ownWorkspace)
    }

    const [payment] = await transaction
      .select()
      .from(closingPayments)
      .where(
        and(
          eq(closingPayments.id, paymentId),
          eq(closingPayments.workspaceId, workspaceId)
        )
      )

    if (!payment || !isOfPlan(payment)) {
      throw voucherNotFound()
    }

    return change({ transaction, actor, workspace, payment })
  })
}

// Runs a finance change on either a project or a workspace, locking its owner first.
export function changeOwnerAsFinance<Result>(
  {
    ctx,
    owner,
    paymentId,
  }: { ctx: ActionContext; owner: PaymentOwner; paymentId: string },
  change: (inside: InOwnerFinance) => Promise<Result>
): Promise<Result> {
  if ("projectId" in owner) {
    return changeAsFinance(
      { ctx, projectId: owner.projectId, paymentId },
      ({ transaction, actor, project, payment }) =>
        change({
          transaction,
          actor,
          owner,
          target: { kind: "project", project },
          payment,
        })
    )
  }

  return changeWorkspaceAsFinance(
    { ctx, workspaceId: owner.workspaceId, paymentId },
    ({ transaction, actor, workspace, payment }) =>
      change({
        transaction,
        actor,
        owner,
        target: { kind: "workspace", workspace },
        payment,
      })
  )
}
