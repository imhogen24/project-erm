"use client"

import { useForm } from "react-hook-form"

import { Button } from "@imhogen/ui/components/ui/button"
import { DialogForm, type SaveForm } from "@/components/groups/form-dialog"
import {
  ChangeDialog,
  ReasonForm,
  useFocusAfter,
} from "@/components/phases/change-dialog"
import {
  agreeMarkAction,
  answerMarkAction,
  askMarkAgainAction,
} from "@/lib/phase-actions"
import { askAgainFields, checkedFields } from "@/lib/phase-fields"
import { checkButtonId } from "@/lib/phase-page"
import { markRowId } from "@/lib/project-paths"

type OfMark = { projectId: string; markId: string; title: string }

// A student's answer to a mark: what was checked. The button goes with it, so the
// keyboard goes on to the next one, or to the box.
export function CheckMark({
  projectId,
  markId,
  title,
  focusAfter,
}: OfMark & { focusAfter: string[] }) {
  const mayBeGone = useFocusAfter(focusAfter)

  return (
    <ChangeDialog
      title={`No change needed in ${title}?`}
      trigger={
        <Button
          id={checkButtonId(markId)}
          aria-describedby={markRowId(markId)}
          className="w-fit"
        >
          No change needed
        </Button>
      }
      mayBeGone={mayBeGone}
    >
      {(save) => (
        <ReasonForm
          fields={checkedFields}
          label="What did you check?"
          button="No change needed"
          busyButton="Saving…"
          run={(values) => answerMarkAction(projectId, markId, values)}
          save={save}
        />
      )}
    </ChangeDialog>
  )
}

function AgreeForm({
  run,
  save,
}: {
  run: () => ReturnType<typeof agreeMarkAction>
  save: SaveForm
}) {
  const { formState, handleSubmit } = useForm()

  return (
    <DialogForm
      busy={formState.isSubmitting}
      button="Agree"
      busyButton="Agreeing…"
      onSubmit={handleSubmit(() => save(run, () => undefined))}
    />
  )
}

// The confirmed supervisor's two replies to an answer on an approved phase. Both lead
// on to what waits for them.
export function SettleMark({
  title,
  ...mark
}: OfMark & {
  // When the answer on the page was given: another one is never decided unseen.
  answeredAt: Date
}) {
  const about = { "aria-describedby": markRowId(mark.markId) }

  return (
    <div className="flex flex-wrap gap-2 @xl:flex-col">
      <ChangeDialog
        title={`${title} still holds?`}
        trigger={<Button {...about}>Agree</Button>}
      >
        {(save) => <AgreeForm run={() => agreeMarkAction(mark)} save={save} />}
      </ChangeDialog>
      <ChangeDialog
        title={`Ask again about ${title}`}
        trigger={
          <Button {...about} variant="secondary">
            Ask again
          </Button>
        }
      >
        {(save) => (
          <ReasonForm
            fields={askAgainFields}
            label="What should the team look at?"
            button="Ask again"
            busyButton="Asking…"
            run={(values) => askMarkAgainAction(mark, values)}
            save={save}
          />
        )}
      </ChangeDialog>
    </div>
  )
}
