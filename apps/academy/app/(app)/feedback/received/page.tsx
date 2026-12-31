import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import { QuestionsPageRatings } from "@/components/app-feedback/questions-page-ratings"
import { ReceivedFeedback } from "@/components/app-feedback/received-feedback"
import { ReceivedFilters } from "@/components/app-feedback/received-filters"
import { LookGhostList, LookLoading } from "@/components/look/ghost"
import { LookPart } from "@/components/look/part"
import {
  feedbackQuery,
  RECEIVED_FEEDBACK_PATH,
  receivedFeedbackAddress,
  type FeedbackQuery,
} from "@/lib/app-feedback"
import { myContext, orNotFound } from "@/lib/projects"
import { whatWorks } from "@/lib/website"
import { QUESTIONS_PATH } from "@/lib/website-theme"
import { requireFeedbackStaff } from "@/server/app-feedback/lock-feedback"
import { listReceivedFeedback } from "@/server/app-feedback/read-feedback"
import { readPageRatings } from "@/server/page-ratings/read-ratings"

async function readReceived(query: FeedbackQuery) {
  const ctx = await myContext()

  const [found, ratings] = await Promise.all([
    listReceivedFeedback({ ctx, input: query }),
    readPageRatings({ ctx, input: { page: QUESTIONS_PATH } }),
  ])

  return (
    <>
      <ReceivedFeedback
        {...found}
        isNarrowed={receivedFeedbackAddress(query) !== RECEIVED_FEEDBACK_PATH}
      />
      <QuestionsPageRatings ratings={ratings} />
    </>
  )
}

// What people say of Academy, for IMHOGEN's staff. Anyone else gets the 404, finance staff
// too, which is why that is asked before anything is sent.
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string | string[]
    state?: string | string[]
    role?: string | string[]
    part?: string | string[]
  }>
}) {
  const query = feedbackQuery(await searchParams, whatWorks.publicQuotes)
  const { database, actor } = await myContext()

  await orNotFound(requireFeedbackStaff(database, actor))

  return (
    <AppFrame current={RECEIVED_FEEDBACK_PATH}>
      <PageSheet
        title="Received feedback"
        toolbar={
          <ReceivedFilters query={query} hasQuotes={whatWorks.publicQuotes} />
        }
      >
        <div className="look-page">
          <LookPart
            ghost={
              <LookLoading>
                <LookGhostList rows={8} />
              </LookLoading>
            }
            read={() => readReceived(query)}
          />
        </div>
      </PageSheet>
    </AppFrame>
  )
}
