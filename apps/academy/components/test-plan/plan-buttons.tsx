"use client"

import { useHasUnsaved } from "@imhogen/ui/components/leave-guard"
import { Button } from "@imhogen/ui/components/ui/button"
import {
  ChangeDialog,
  ReasonForm,
  useFocusAfter,
} from "@/components/phases/change-dialog"
import { YesForm } from "@/components/thesis/yes-form"
import { TEST_PLAN_ID } from "@/lib/test-plan"
import {
  approvePlanAction,
  askForPlanApprovalAction,
  askForPlanChangesAction,
} from "@/lib/test-plan-actions"
import { revisionsFields } from "@/lib/thesis-feedback"

// Each button goes with the state it was for, so the keyboard goes on to the box. All are
// off while the form has changes that are not saved: they are about the saved plan.
const AFTER = [TEST_PLAN_ID]

export function AskForApproval({
  projectId,
  isComplete,
}: {
  projectId: string
  isComplete: boolean
}) {
  const mayBeGone = useFocusAfter(AFTER)
  const hasUnsaved = useHasUnsaved()

  return (
    <ChangeDialog
      title="Ask for approval of the test plan?"
      trigger={
        <Button disabled={!isComplete || hasUnsaved}>Ask for approval</Button>
      }
      mayBeGone={mayBeGone}
    >
      {(save) => (
        <YesForm
          button="Ask for approval"
          busyButton="Asking…"
          run={() => askForPlanApprovalAction(projectId)}
          save={save}
        />
      )}
    </ChangeDialog>
  )
}

// What the page shows, so another plan is never decided unseen.
type OfPlan = { projectId: string; hash: string }

export function ApprovePlan(plan: OfPlan) {
  const mayBeGone = useFocusAfter(AFTER)
  const hasUnsaved = useHasUnsaved()

  return (
    <ChangeDialog
      title="Approve the test plan?"
      trigger={<Button disabled={hasUnsaved}>Approve test plan</Button>}
      mayBeGone={mayBeGone}
    >
      {(save) => (
        <YesForm
          button="Approve test plan"
          busyButton="Approving…"
          run={() => approvePlanAction(plan)}
          save={save}
        />
      )}
    </ChangeDialog>
  )
}

export function AskForChanges(plan: OfPlan) {
  const mayBeGone = useFocusAfter(AFTER)
  const hasUnsaved = useHasUnsaved()

  return (
    <ChangeDialog
      title="Ask for changes to the test plan"
      trigger={
        <Button variant="secondary" disabled={hasUnsaved}>
          Ask for changes
        </Button>
      }
      mayBeGone={mayBeGone}
    >
      {(save) => (
        <ReasonForm
          fields={revisionsFields}
          label="What needs changing?"
          button="Ask for changes"
          busyButton="Asking…"
          run={(values) => askForPlanChangesAction(plan, values)}
          save={save}
        />
      )}
    </ChangeDialog>
  )
}
