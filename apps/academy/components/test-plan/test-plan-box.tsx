import { shownDay } from "@imhogen/engine/fields/shown-day"

import { FieldItem, TableBox } from "@imhogen/ui/components/sheet-table"
import { Line } from "@/components/table-line"
import {
  ApprovePlan,
  AskForApproval,
  AskForChanges,
} from "@/components/test-plan/plan-buttons"
import { dayOf } from "@/lib/project-calendar"
import { TEST_PLAN_ID, testPlanNames, type TestPlanBox } from "@/lib/test-plan"

// Where the test plan stands with the supervisor, above its sheet, with the buttons of
// whoever reads it.
export function TestPlan({
  projectId,
  shown: { state, by, at, comment, hash, isComplete, may },
}: {
  projectId: string
  shown: TestPlanBox
}) {
  const mayAsk = may.ask && state !== "waiting" && state !== "approved"

  const seen =
    may.decide && hash && (state === "waiting" || state === "approved")
      ? { projectId, hash }
      : undefined

  // By and Date are of the request while it waits, and otherwise of the decision.
  const isWaiting = state === "waiting"

  return (
    // Takes the focus once a button is gone.
    <div id={TEST_PLAN_ID} tabIndex={-1} className="outline-none">
      <TableBox title="Test plan">
        <div className="grid gap-x-6 gap-y-4 p-4 @md:grid-cols-2 @3xl:grid-cols-3">
          <FieldItem label="Approval">
            <span
              className="status-chip w-fit whitespace-nowrap"
              data-open={state !== "approved" && state !== "not_asked"}
            >
              {testPlanNames[state]}
            </span>
          </FieldItem>
          <FieldItem label={isWaiting ? "Asked by" : "Decided by"}>
            <Line>{by ?? "-"}</Line>
          </FieldItem>
          <FieldItem label={isWaiting ? "Waiting since" : "Date"}>
            <Line>{at ? shownDay(dayOf(at)) : "-"}</Line>
          </FieldItem>
          {comment && (
            <div className="col-span-full">
              <FieldItem label="What to change">
                <Line typed>{comment}</Line>
              </FieldItem>
            </div>
          )}
          {(mayAsk || seen) && (
            <div className="col-span-full flex flex-wrap gap-2">
              {mayAsk && (
                <AskForApproval projectId={projectId} isComplete={isComplete} />
              )}
              {seen && isWaiting && <ApprovePlan {...seen} />}
              {seen && <AskForChanges {...seen} />}
            </div>
          )}
        </div>
      </TableBox>
    </div>
  )
}
