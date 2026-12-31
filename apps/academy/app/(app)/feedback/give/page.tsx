import { notFound } from "next/navigation"

import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import { FeedbackForm } from "@/components/app-feedback/feedback-form"
import { OwnFeedbackBox } from "@/components/app-feedback/own-feedback"
import { GIVE_FEEDBACK_PATH } from "@/lib/app-feedback"
import { contact, EMAIL_HREF } from "@/lib/contact"
import { mayGiveFeedback } from "@/lib/my-app-feedback"
import { myContext } from "@/lib/projects"
import { whatWorks } from "@/lib/website"
import { feedbackChoicesOf } from "@/server/app-feedback/feedback-choices"
import { listOwnFeedback } from "@/server/app-feedback/read-feedback"

// Where a student or a lecturer says what they think of Academy, and sees what they sent.
// Staff without such an account get the 404.
export default async function Page() {
  if (!(await mayGiveFeedback())) {
    notFound()
  }

  const ctx = await myContext()

  const [choices, feedback] = await Promise.all([
    feedbackChoicesOf(ctx.database, ctx.actor),
    listOwnFeedback({ ctx }),
  ])

  return (
    <AppFrame current={GIVE_FEEDBACK_PATH}>
      <PageSheet title="Feedback">
        <div className="look-overview">
          <FeedbackForm
            choices={choices}
            hasQuotes={whatWorks.publicQuotes}
            beside={
              <p className="look-words look-ink-quiet">
                Urgent, or about a payment?{" "}
                <a href={EMAIL_HREF} className="look-text-link">
                  {contact.email}
                </a>
              </p>
            }
          />
          <OwnFeedbackBox feedback={feedback} />
        </div>
      </PageSheet>
    </AppFrame>
  )
}
