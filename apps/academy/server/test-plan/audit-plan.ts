import { writeAudit } from "@imhogen/engine/audit"
import type { TransactionContext } from "@imhogen/engine/context"
import type { JsonValue } from "@imhogen/engine/db/schema"

import type { TestPlanState } from "@/lib/test-plan"

import { PLAN_WORKBOOK } from "./plan-state"

// A line in the audit log about the project for each step of the approval of its plan.
// The database's actions are shared with the ERM and have none for a review, so each is
// an update, as for a chapter of the thesis.
export const auditPlan = (
  { transaction, actor }: TransactionContext,
  projectId: string,
  before: TestPlanState,
  after: Record<string, JsonValue>
) =>
  writeAudit(
    transaction,
    { recordId: null, projectId, actor, action: "updated" },
    [
      {
        field: `test_plan.${PLAN_WORKBOOK}`,
        oldValue: { review: before },
        newValue: after,
      },
    ]
  )
