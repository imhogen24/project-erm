import { shownDay } from "@imhogen/engine/fields/shown-day"

import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import { InboxTable, type ShownRow } from "@/components/inbox/inbox-table"
import { ShowChoice } from "@/components/inbox/show-choice"
import {
  agoText,
  isPassed,
  isShownIn,
  readShow,
  type InboxRow,
} from "@/lib/inbox"
import { readMyInbox } from "@/lib/my-inbox"
import { dayOf } from "@/lib/project-calendar"
import { INBOX_PATH } from "@/lib/project-paths"
import { countMyReviews } from "@/lib/projects"

const shownRow = ({ since, due, ...row }: InboxRow, now: Date): ShownRow => ({
  ...row,
  since: { day: shownDay(dayOf(since)), ago: agoText(since, now) },
  due:
    due === undefined
      ? undefined
      : {
          day: shownDay(due),
          isPassed: isPassed({ due }, dayOf(now)),
        },
})

// Everything that waits for the signed-in person, from all their projects. It is there
// for everyone: whoever is on no project has nothing in it.
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const [params, rows, { supervises }] = await Promise.all([
    searchParams,
    readMyInbox(),
    countMyReviews(),
  ])

  const show = readShow(params.show, { supervises })
  const now = new Date()

  return (
    <AppFrame current={INBOX_PATH}>
      <PageSheet
        title="Inbox"
        below={
          <p className="text-sm text-muted-foreground">{rows.length} waiting</p>
        }
        toolbar={
          rows.length > 0 && <ShowChoice show={show} supervises={supervises} />
        }
      >
        <div className="@container relative">
          <InboxTable
            rows={rows
              .filter((row) => isShownIn(row, show))
              .map((row) => shownRow(row, now))}
            isAnyWaiting={rows.length > 0}
          />
        </div>
      </PageSheet>
    </AppFrame>
  )
}
