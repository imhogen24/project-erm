"use client"

import { useForm } from "react-hook-form"

import { Button } from "@imhogen/ui/components/ui/button"
import { DialogForm, type SaveForm } from "@/components/groups/form-dialog"
import { ChangeDialog, useFocusAfter } from "@/components/phases/change-dialog"
import { submitForThesisOnlyAction } from "@/lib/phase-actions"
import { PASS_REASONS_ID, PHASE_STATE_ID } from "@/lib/phase-page"

type OfPhase = { projectId: string; workbook: string }

const AFTER = [PHASE_STATE_ID]

function SubmitForm({
  projectId,
  workbook,
  save,
}: OfPhase & { save: SaveForm }) {
  const { formState, handleSubmit } = useForm()

  return (
    <DialogForm
      busy={formState.isSubmitting}
      button="Submit"
      busyButton="Submitting…"
      onSubmit={handleSubmit(() =>
        save(
          () => submitForThesisOnlyAction({ projectId, workbook }),
          () => undefined
        )
      )}
    />
  )
}

// Submits a phase whose tests still fail for a thesis-only pass, after a question. Off
// until every failure is explained and all else holds. A refusal stays in the question,
// and closing it reads the page again. Once it is submitted the button is gone, and the
// keyboard goes on to the phase's state.
export function SubmitThesisOnly({
  title,
  isReady,
  ...of
}: OfPhase & { title: string; isReady: boolean }) {
  const mayBeGone = useFocusAfter(AFTER)

  return (
    <ChangeDialog
      title={`Submit ${title} for a thesis-only pass?`}
      mayBeGone={mayBeGone}
      trigger={
        <Button
          variant="secondary"
          disabled={!isReady}
          aria-describedby={isReady ? undefined : PASS_REASONS_ID}
        >
          Submit for a thesis-only pass
        </Button>
      }
    >
      {(save) => <SubmitForm {...of} save={save} />}
    </ChangeDialog>
  )
}
