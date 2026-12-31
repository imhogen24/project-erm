import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import {
  FeedbackButtons,
  OpenedFeedbackParts,
} from "@/components/app-feedback/opened-feedback"
import { LookChip } from "@/components/look/panel"
import { LookState } from "@/components/look/state"
import {
  FEEDBACK_STATE_ID,
  ratingText,
  RECEIVED_FEEDBACK_PATH,
} from "@/lib/app-feedback"
import { myContext, orNotFound } from "@/lib/projects"
import { openFeedback } from "@/server/app-feedback/read-feedback"

// One piece of feedback with everything that was done to it, for IMHOGEN's staff. Anyone
// else gets the 404.
export default async function Page({
  params,
}: {
  params: Promise<{ feedbackId: string }>
}) {
  const { feedbackId } = await params

  const feedback = await orNotFound(
    openFeedback({ ctx: await myContext(), input: { feedbackId } })
  )

  return (
    <AppFrame current={RECEIVED_FEEDBACK_PATH}>
      <PageSheet
        above={
          <BackLink href={RECEIVED_FEEDBACK_PATH}>Received feedback</BackLink>
        }
        title={`Feedback from ${feedback.writer.name}`}
        below={
          <div className="look-facts">
            {/* Takes the focus once a button that changed it is gone. */}
            <LookState
              id={FEEDBACK_STATE_ID}
              kind="app_feedback"
              is={feedback.state}
            />
            <LookChip>{ratingText(feedback.rating)}</LookChip>
          </div>
        }
        actions={<FeedbackButtons feedback={feedback} />}
      >
        <OpenedFeedbackParts feedback={feedback} />
      </PageSheet>
    </AppFrame>
  )
}
