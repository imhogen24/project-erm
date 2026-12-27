import { writeAudit, type Transaction } from "@imhogen/engine/audit"
import type { Reader } from "@imhogen/engine/permissions"
import { and, eq, sql } from "drizzle-orm"

import type { FailedTest } from "@/db/project-lists"
import { phaseTestExplanations, type PhaseTestExplanation } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"

import { explanationField } from "./signature-audit"

type PhaseOf = { projectId: string; workbook: Workbook }

// Every text the team wrote about a test of a phase, also of one that passes now.
export const explanationsOf = (
  database: Reader,
  { projectId, workbook }: PhaseOf
): Promise<PhaseTestExplanation[]> =>
  database
    .select()
    .from(phaseTestExplanations)
    .where(
      and(
        eq(phaseTestExplanations.projectId, projectId),
        eq(phaseTestExplanations.workbook, workbook)
      )
    )

type Texts = { testId: string; why: string; next: string }

// Saves these texts, each with a line in the audit log. The same texts change
// nothing. The caller holds the phase.
export async function saveExplanations(
  {
    transaction,
    actor,
    projectId,
  }: { transaction: Transaction; actor: string; projectId: string },
  {
    workbook,
    texts,
    now,
    reason,
  }: { workbook: Workbook; texts: readonly Texts[]; now: Date; reason?: string }
): Promise<void> {
  const stored = await explanationsOf(transaction, { projectId, workbook })

  for (const { testId, why, next } of texts) {
    const before = stored.find((each) => each.testId === testId)

    if (before?.why === why && before.next === next) {
      continue
    }

    const set = { why, next, changedBy: actor, changedAt: now }

    await transaction
      .insert(phaseTestExplanations)
      .values({ projectId, workbook, testId, ...set })
      .onConflictDoUpdate({
        target: [
          phaseTestExplanations.projectId,
          phaseTestExplanations.workbook,
          phaseTestExplanations.testId,
        ],
        set: { ...set, revision: sql`${phaseTestExplanations.revision} + 1` },
      })
    await writeAudit(
      transaction,
      { recordId: null, projectId, actor, action: "updated", reason },
      [
        {
          field: explanationField(workbook, testId),
          oldValue: before ? { why: before.why, next: before.next } : null,
          newValue: { why, next },
        },
      ]
    )
  }
}

// The texts of tests as they were kept with an approval.
export const textsOf = (tests: readonly FailedTest[]): Texts[] =>
  tests.flatMap(({ id, why, next }) =>
    why && next ? [{ testId: id, why, next }] : []
  )
