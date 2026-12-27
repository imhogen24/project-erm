import type { Reader } from "@imhogen/engine/permissions"
import { and, desc, eq, inArray } from "drizzle-orm"

import { people, phaseSubmissions, type PhaseSubmission } from "@/db/schema"

export type StoredApproval = Pick<
  PhaseSubmission,
  | "projectId"
  | "workbook"
  | "result"
  | "isThesisOnly"
  | "usedUp"
  | "failedTests"
> & { reason: string | null; at: Date; by: string }

// The approval in force of each phase of these projects: its latest submission that
// was approved. A phase approved without one has none, and counts as ordinary. When a
// version is put back, its own approval is the latest again.
export async function approvalsInForce(
  database: Reader,
  projectIds: string[]
): Promise<StoredApproval[]> {
  if (projectIds.length === 0) {
    return []
  }

  const rows = await database
    .select({
      projectId: phaseSubmissions.projectId,
      workbook: phaseSubmissions.workbook,
      result: phaseSubmissions.result,
      isThesisOnly: phaseSubmissions.isThesisOnly,
      usedUp: phaseSubmissions.usedUp,
      failedTests: phaseSubmissions.failedTests,
      reason: phaseSubmissions.thesisOnlyReason,
      at: phaseSubmissions.decidedAt,
      by: people.name,
    })
    .from(phaseSubmissions)
    .innerJoin(people, eq(people.id, phaseSubmissions.decidedBy))
    .where(
      and(
        inArray(phaseSubmissions.projectId, projectIds),
        eq(phaseSubmissions.decision, "approved")
      )
    )
    .orderBy(
      desc(phaseSubmissions.decidedAt),
      desc(phaseSubmissions.submittedAt),
      desc(phaseSubmissions.id)
    )

  const latest = Map.groupBy(
    rows,
    ({ projectId, workbook }) => `${projectId} ${workbook}`
  )

  // The database refuses a decided submission without its time.
  return [...latest.values()].map(([row]) => ({ ...row!, at: row!.at! }))
}
