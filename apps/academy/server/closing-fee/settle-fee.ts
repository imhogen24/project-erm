import { writeAudit, type Transaction } from "@imhogen/engine/audit"
import { and, eq, isNull } from "drizzle-orm"

import type { ClosingSettlement } from "@/db/closing-lists"
import { closingPayments } from "@/db/schema"
import { closingFeePath } from "@/lib/project-paths"
import { clearWaiting } from "@/server/phases/tell-review"
import { studentsOn, supervisorOn } from "@/server/projects/project-people"
import { tellPeople } from "@/server/projects/tell-people"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"
import { unlockCleanCopy } from "@/server/workspaces/clean-copy"

// Settles the closing fee inside the caller's transaction, which holds the project
// (lockProject): the thesis loses its watermark, and every student and the confirmed
// supervisor hear of it. The final approval stays the supervisor's. A payment that is
// settled or has ended stays as it is. It checks nobody's rights: the caller does.
export async function settleFee(
  transaction: Transaction,
  {
    paymentId,
    how,
    project,
    actor,
    now,
  }: {
    paymentId: string
    how: ClosingSettlement
    project: { id: string; name: string }
    // Whoever settled it, such as the person whose money was the last.
    actor: string
    now: Date
  }
): Promise<void> {
  const settled = await transaction
    .update(closingPayments)
    .set({ settledAt: now, settledHow: how })
    .where(
      and(
        eq(closingPayments.id, paymentId),
        eq(closingPayments.projectId, project.id),
        isNull(closingPayments.settledAt),
        isNull(closingPayments.endedAt)
      )
    )
    .returning({ id: closingPayments.id })

  if (settled.length === 0) {
    return
  }

  await unlockCleanCopy(transaction, project.id, now)
  await writeAudit(
    transaction,
    {
      recordId: null,
      projectId: project.id,
      actor,
      action: "updated",
      at: now,
    },
    [{ field: "closing_fee", oldValue: "owed", newValue: how }]
  )

  // Nobody is asked for a share any more.
  await clearWaiting(transaction, ["closing_fee_asked"], {
    projectId: project.id,
  })

  const supervisor = await supervisorOn(transaction, project.id)

  const isConfirmed =
    supervisor !== undefined &&
    (await isConfirmedSupervisor(transaction, {
      projectId: project.id,
      personId: supervisor.id,
    }))

  await tellPeople(
    { transaction, actor, projectId: project.id },
    {
      to: [
        ...(await studentsOn(transaction, project.id)),
        ...(isConfirmed ? [supervisor] : []),
      ],
      actorToo: true,
      kind: "closing_fee_paid",
      title: `The closing fee of ${project.name} is paid`,
      path: closingFeePath(project.id),
    }
  )
}
