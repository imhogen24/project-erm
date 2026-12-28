import type { Transaction } from "@imhogen/engine/audit"
import { eq } from "drizzle-orm"

import type { ClosingPurchase, PlanPurchase } from "@/db/closing-lists"
import {
  closingPayments,
  workspaces,
  type ClosingPayment,
  type Workspace,
} from "@/db/schema"
import { isPlanPurchase } from "@/lib/plan-passes"
import { planChargePath } from "@/lib/plan-page"
import { chargePath } from "@/lib/project-paths"
import { lockProject } from "@/server/projects/with-project"
import { workspaceNotFound } from "@/server/workspaces/workspace-errors"

// Whom a payment belongs to: a project that is closed with it, or a workspace that buys a
// plan. The database keeps it to exactly one. Everything that differs between the two
// starts from here.
export type PaymentOwner = { projectId: string } | { workspaceId: string }

export type ProjectPayment = ClosingPayment & {
  projectId: string
  bought: ClosingPurchase
}

export type PlanPayment = ClosingPayment & {
  workspaceId: string
  bought: PlanPurchase
}

type Owned = { projectId: string | null; workspaceId: string | null }

export const ownerOf = ({ projectId, workspaceId }: Owned): PaymentOwner =>
  projectId === null ? { workspaceId: workspaceId! } : { projectId }

export const isOfProject = (
  payment: ClosingPayment
): payment is ProjectPayment =>
  payment.projectId !== null && !isPlanPurchase(payment.bought)

export const isOfPlan = (payment: ClosingPayment): payment is PlanPayment =>
  payment.workspaceId !== null && isPlanPurchase(payment.bought)

// The payments of this project or workspace, in SQL.
export const belongsTo = (owner: PaymentOwner) =>
  "projectId" in owner
    ? eq(closingPayments.projectId, owner.projectId)
    : eq(closingPayments.workspaceId, owner.workspaceId)

// Holds a workspace's row until the transaction ends. Its purchases, its projects and its
// plan are all changed one after the other.
export async function lockWorkspace(
  transaction: Transaction,
  workspaceId: string
): Promise<Workspace> {
  const [workspace] = await transaction
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .for("no key update")

  if (!workspace) {
    throw workspaceNotFound()
  }

  return workspace
}

// Always the owner first, then the charge. A purchase never holds a project, so the two
// kinds never wait for each other.
export async function lockOwner(
  transaction: Transaction,
  owner: PaymentOwner
): Promise<void> {
  await ("projectId" in owner
    ? lockProject(transaction, owner.projectId)
    : lockWorkspace(transaction, owner.workspaceId))
}

// Where a person comes back to from the payment page.
export const returnPathOf = (owner: PaymentOwner, reference: string) =>
  "projectId" in owner
    ? chargePath(owner.projectId, reference)
    : planChargePath(owner.workspaceId, reference)
