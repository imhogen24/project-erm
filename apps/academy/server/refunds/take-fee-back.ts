import { writeAudit, type Transaction } from "@imhogen/engine/audit"
import { and, eq, isNull } from "drizzle-orm"

import type { ClosingSettlement } from "@/db/closing-lists"
import { closingPayments, projects, type ClosingPayment } from "@/db/schema"
import { closingFeePath } from "@/lib/project-paths"
import { whoHears } from "@/server/closing-fee/who-hears"
import { stopSharingIn } from "@/server/portfolio/share-portfolio"
import { tellPeople } from "@/server/projects/tell-people"
import { lockProject, type Project } from "@/server/projects/with-project"
import { lockCleanCopy } from "@/server/workspaces/clean-copy"

type Taking = {
  payment: ClosingPayment
  project: Pick<Project, "id" | "name" | "requestId">
  actor: string
  reason: string
  now: Date
}

const titleOf: Record<ClosingSettlement, (name: string) => string> = {
  paid: (name) => `The closing fee of ${name} was refunded`,
  voucher: (name) => `The voucher of ${name} was taken back`,
  covered: (name) => `The closing fee of ${name} is owed again`,
}

// The design project that a research payment covers now, held until the change is saved.
// The caller holds the research project, which is always locked first.
export async function lockCoveredDesign(
  transaction: Transaction,
  paymentId: string
) {
  const covered = and(
    eq(closingPayments.coveredBy, paymentId),
    isNull(closingPayments.endedAt)
  )

  const [before] = await transaction
    .select({ projectId: closingPayments.projectId })
    .from(closingPayments)
    .where(covered)

  if (!before?.projectId) {
    return undefined
  }

  await lockProject(transaction, before.projectId)

  // Read again, as closing the design early ends its payment.
  const [design] = await transaction
    .select({ project: projects, payment: closingPayments })
    .from(closingPayments)
    .innerJoin(projects, eq(projects.id, closingPayments.projectId))
    .where(covered)

  return design
}

// Takes a settled closing fee back inside the caller's transaction, which holds the
// project: the payment ends, the thesis has its watermark again, and the portfolio page
// is private. The same happens to the design project it covered. A final approval that was
// given stays, and so does everything the team wrote. It moves no money and checks
// nobody's rights: the caller does.
export async function takeFeeBack(
  transaction: Transaction,
  { payment, project, actor, reason, now }: Taking,
  // The ID of the research project whose payment covered this one.
  coveredBy?: string
): Promise<void> {
  const design = await lockCoveredDesign(transaction, payment.id)

  await transaction
    .update(closingPayments)
    .set({ endedAt: now, takenBackBy: actor })
    .where(eq(closingPayments.id, payment.id))
  await lockCleanCopy(transaction, project.id)
  await stopSharingIn(transaction, { actor, project, now })
  await writeAudit(
    transaction,
    {
      recordId: null,
      projectId: project.id,
      actor,
      action: "updated",
      reason,
      at: now,
    },
    [{ field: "closing_fee", oldValue: payment.settledHow, newValue: "owed" }]
  )
  await tellPeople(
    { transaction, actor, projectId: project.id },
    {
      to: await whoHears(transaction, project.id),
      // Finance staff who are on the team of a covered design hear of it too.
      actorToo: true,
      kind: "closing_fee_refunded",
      title: titleOf[payment.settledHow!](project.name),
      text: coveredBy
        ? `It was paid with ${coveredBy}, whose fee was refunded. The clean thesis is locked again.`
        : "The clean thesis is locked again.",
      path: closingFeePath(project.id),
    }
  )

  if (design) {
    await takeFeeBack(
      transaction,
      { ...design, actor, reason, now },
      project.requestId
    )
  }
}
