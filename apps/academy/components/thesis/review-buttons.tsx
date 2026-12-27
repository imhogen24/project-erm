"use client"

import { saveAll } from "@imhogen/ui/components/leave-guard"
import { Button } from "@imhogen/ui/components/ui/button"
import { NOT_SAVED } from "@/components/groups/form-dialog"
import {
  ChangeDialog,
  ReasonForm,
  useFocusAfter,
} from "@/components/phases/change-dialog"
import { YesForm } from "@/components/thesis/yes-form"
import type { SaveResult } from "@/lib/run-change"
import {
  approveChapterAction,
  askForRevisionsAction,
  handOverChapterAction,
} from "@/lib/thesis-actions"
import { revisionsFields } from "@/lib/thesis-feedback"
import { CHAPTER_REVIEW_ID } from "@/lib/thesis-page"
import type { SupervisorReview } from "@/lib/thesis-review"

// Each button goes with the state it was for, so the keyboard goes on to the box.
const AFTER = [CHAPTER_REVIEW_ID]

type OfChapter = { projectId: string; toolId: string; code: string }

// A student hands the chapter over, with what they just typed in it.
export function HandOverChapter({
  code,
  isComplete,
  ...chapter
}: OfChapter & { isComplete: boolean }) {
  const mayBeGone = useFocusAfter(AFTER)

  const run = async (): Promise<SaveResult> =>
    (await saveAll())
      ? handOverChapterAction(chapter)
      : { status: "refused", message: NOT_SAVED, errors: {} }

  return (
    <ChangeDialog
      title={`Hand over ${code} for review?`}
      trigger={<Button disabled={!isComplete}>Ready for review</Button>}
      mayBeGone={mayBeGone}
    >
      {(save) => (
        <YesForm
          button="Ready for review"
          busyButton="Handing over…"
          run={run}
          save={save}
        />
      )}
    </ChangeDialog>
  )
}

type OfReview = OfChapter & {
  // What the page shows, so another one is never decided unseen.
  hash: string
  seen: SupervisorReview
}

export function ApproveChapter({ code, ...review }: OfReview) {
  const mayBeGone = useFocusAfter(AFTER)

  return (
    <ChangeDialog
      title={`Approve ${code}?`}
      trigger={<Button>Approve</Button>}
      mayBeGone={mayBeGone}
    >
      {(save) => (
        <YesForm
          button="Approve"
          busyButton="Approving…"
          run={() => approveChapterAction(review)}
          save={save}
        />
      )}
    </ChangeDialog>
  )
}

export function AskForRevisions({ code, ...review }: OfReview) {
  const mayBeGone = useFocusAfter(AFTER)

  return (
    <ChangeDialog
      title={`Ask for revisions of ${code}`}
      trigger={<Button variant="secondary">Ask for revisions</Button>}
      mayBeGone={mayBeGone}
    >
      {(save) => (
        <ReasonForm
          fields={revisionsFields}
          label="What needs changing?"
          button="Ask for revisions"
          busyButton="Asking…"
          run={(values) => askForRevisionsAction(review, values)}
          save={save}
        />
      )}
    </ChangeDialog>
  )
}
