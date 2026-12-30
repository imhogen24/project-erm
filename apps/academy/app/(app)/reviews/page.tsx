import { notFound } from "next/navigation"

import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { JustDecided } from "@/components/reviews/just-decided"
import { AppFrame } from "@/components/app-frame"
import { LookPart } from "@/components/look/part"
import { LookLoading, LookGhostList } from "@/components/look/ghost"
import { PhasesToReview } from "@/components/reviews/phases-to-review"
import { REVIEWS_PATH } from "@/lib/project-paths"
import { countMyReviews, myContext, orNotFound } from "@/lib/projects"
import { listReviews } from "@/server/phases/read-reviews"

async function readReviews() {
  const now = new Date()

  const reviews = await orNotFound(listReviews({ ctx: await myContext(), now }))

  return <PhasesToReview reviews={reviews} now={now} />
}

// Every phase, change request, answer about changed data and thesis that waits for this
// supervisor, from all their teams, and what they decided last. Whoever supervises no project gets the 404.
export default async function Page() {
  const { supervises, waiting } = await countMyReviews()

  if (!supervises) {
    notFound()
  }

  return (
    <AppFrame current={REVIEWS_PATH}>
      <PageSheet
        title="Phases to review"
        below={
          <div className="look-facts">
            <span>{waiting} waiting</span>
            <JustDecided />
          </div>
        }
      >
        <div className="look-page">
          <LookPart
            ghost={
              <LookLoading>
                <LookGhostList rows={4} />
                <LookGhostList rows={2} />
              </LookLoading>
            }
            read={readReviews}
          />
        </div>
      </PageSheet>
    </AppFrame>
  )
}
