import { shownDay } from "@imhogen/engine/fields/shown-day"

import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import { InboxTable, type ShownRow } from "@/components/inbox/inbox-table"
import { ShowChoice } from "@/components/inbox/show-choice"
import { LookPart } from "@/components/look/part"
import { LookLoading, LookGhost, LookGhostList } from "@/components/look/ghost"
import {
  agoText,
  isPassed,
  isShownIn,
  readShow,
  type InboxRow,
  type Show,
} from "@/lib/inbox"
import { readMyInbox } from "@/lib/my-inbox"
import { dayOf } from "@/lib/project-calendar"
import { INBOX_PATH } from "@/lib/project-paths"
import { countMyReviews } from "@/lib/projects"
import { requireSession } from "@/lib/session"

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

async function readWaiting({ show }: { show: Show }) {
  const rows = await readMyInbox()
  const now = new Date()

  return (
    <InboxTable
      rows={rows
        .filter((row) => isShownIn(row, show))
        .map((row) => shownRow(row, now))}
      isAnyWaiting={rows.length > 0}
    />
  )
}

async function readCount() {
  return (await readMyInbox()).length
}

async function readChoice({
  show,
  supervises,
}: {
  show: Show
  supervises: boolean
}) {
  return (
    (await readMyInbox()).length > 0 && (
      <ShowChoice show={show} supervises={supervises} />
    )
  )
}

// Everything that waits for the signed-in person, from all their projects. It is there
// for everyone: whoever is on no project has nothing in it.
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireSession()

  const [params, { supervises }] = await Promise.all([
    searchParams,
    countMyReviews(),
  ])

  const show = readShow(params.show, { supervises })

  return (
    <AppFrame current={INBOX_PATH}>
      <PageSheet
        title="Inbox"
        below={
          <p className="text-sm text-muted-foreground">
            <LookPart
              ghost={<LookGhost className="inline-block w-4" />}
              read={readCount}
            />{" "}
            waiting
          </p>
        }
        toolbar={
          <LookPart
            ghost={<LookGhost className="look-ghost-button w-80 rounded-full" />}
            read={() => readChoice({ show, supervises })}
          />
        }
      >
        <div className="look-page">
          <LookPart
            ghost={
              <LookLoading>
                <LookGhostList rows={5} hasFaces isTitleHidden />
              </LookLoading>
            }
            read={() => readWaiting({ show })}
          />
        </div>
      </PageSheet>
    </AppFrame>
  )
}
