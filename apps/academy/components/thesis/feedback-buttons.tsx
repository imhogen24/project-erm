"use client"

import { Button } from "@imhogen/ui/components/ui/button"
import {
  ChangeDialog,
  ReasonForm,
  useFocusAfter,
} from "@/components/phases/change-dialog"
import { YesForm } from "@/components/thesis/yes-form"
import { feedbackRowId } from "@/lib/project-paths"
import {
  answerFeedbackAction,
  askFeedbackAgainAction,
  closeFeedbackAction,
} from "@/lib/thesis-actions"
import {
  answerFeedbackFields,
  askFeedbackAgainFields,
} from "@/lib/thesis-feedback"
import { answerButtonId, closeButtonId } from "@/lib/thesis-page"

type OfPoint = {
  projectId: string
  feedbackId: string
  // FB-03.
  code: string
  // Where the keyboard goes on once the button is gone.
  focusAfter: string[]
}

const about = (feedbackId: string) => ({
  "aria-describedby": feedbackRowId(feedbackId),
  className: "w-fit",
})

export function AnswerFeedback({ code, focusAfter, ...point }: OfPoint) {
  const mayBeGone = useFocusAfter(focusAfter)

  return (
    <ChangeDialog
      title={`Answer ${code}`}
      trigger={
        <Button
          {...about(point.feedbackId)}
          id={answerButtonId(point.feedbackId)}
        >
          Answer
        </Button>
      }
      mayBeGone={mayBeGone}
    >
      {(save) => (
        <ReasonForm
          fields={answerFeedbackFields}
          label="What did you change?"
          button="Answer"
          busyButton="Saving…"
          run={(values) => answerFeedbackAction(point, values)}
          save={save}
        />
      )}
    </ChangeDialog>
  )
}

export function CloseFeedback({ code, focusAfter, ...point }: OfPoint) {
  const mayBeGone = useFocusAfter(focusAfter)

  return (
    <ChangeDialog
      title={`Close ${code}?`}
      trigger={
        <Button
          {...about(point.feedbackId)}
          id={closeButtonId(point.feedbackId)}
        >
          Close
        </Button>
      }
      mayBeGone={mayBeGone}
    >
      {(save) => (
        <YesForm
          button={`Close ${code}`}
          busyButton="Closing…"
          run={() => closeFeedbackAction(point)}
          save={save}
        />
      )}
    </ChangeDialog>
  )
}

export function AskFeedbackAgain({
  code,
  focusAfter,
  ...point
}: OfPoint & {
  // When the answer on the page was given: another one is never sent back unseen.
  answeredAt: Date
}) {
  const mayBeGone = useFocusAfter(focusAfter)

  return (
    <ChangeDialog
      title={`Ask again about ${code}`}
      trigger={
        <Button {...about(point.feedbackId)} variant="secondary">
          Ask again
        </Button>
      }
      mayBeGone={mayBeGone}
    >
      {(save) => (
        <ReasonForm
          fields={askFeedbackAgainFields}
          label="What should the team look at?"
          button="Ask again"
          busyButton="Asking…"
          run={(values) => askFeedbackAgainAction(point, values)}
          save={save}
        />
      )}
    </ChangeDialog>
  )
}
