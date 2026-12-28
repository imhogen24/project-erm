import { writeAudit, type Transaction } from "@imhogen/engine/audit"
import { and, eq, isNotNull, isNull } from "drizzle-orm"

import { closingPayments } from "@/db/schema"

type Ending = { projectId: string; actor: string; now: Date }

const lineOf = ({ projectId, actor, now }: Ending) => ({
  recordId: null,
  projectId,
  actor,
  action: "updated" as const,
  at: now,
})

// Ends the payment a design project's own team had started, before the paid design takes
// its place. The caller holds the project and has checked that nothing counted.
export async function endOwnPayment(
  transaction: Transaction,
  { paymentId, ...ending }: Ending & { paymentId: string }
): Promise<void> {
  await transaction
    .update(closingPayments)
    .set({ endedAt: ending.now })
    .where(eq(closingPayments.id, paymentId))
  await writeAudit(transaction, lineOf(ending), [
    { field: "closing_payment", oldValue: "started", newValue: "ended" },
  ])
}

// Ends the covered payment of a design project that is closed early, so the research
// project's paid design is free again. What it had unlocked stays. The caller holds the
// project.
export async function endCoveredPayment(
  transaction: Transaction,
  ending: Ending
): Promise<void> {
  const ended = await transaction
    .update(closingPayments)
    .set({ endedAt: ending.now })
    .where(
      and(
        eq(closingPayments.projectId, ending.projectId),
        isNotNull(closingPayments.coveredBy),
        isNull(closingPayments.endedAt)
      )
    )
    .returning({ id: closingPayments.id })

  if (ended.length > 0) {
    await writeAudit(transaction, lineOf(ending), [
      { field: "closing_payment", oldValue: "covered", newValue: "ended" },
    ])
  }
}
