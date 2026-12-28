import { timeAgo } from "@imhogen/ui/lib/time-ago"

import type { ItemStatus } from "@/db/minutes-lists"

// What waits for a person, as the page Inbox lists it (server/inbox/read-inbox.ts). No
// row is stored: each is worked out from the work itself.

export const shows = [
  { value: "all", label: "All" },
  { value: "returned", label: "Returned" },
  { value: "changes", label: "Changes" },
  { value: "review", label: "To review" },
  { value: "mentions", label: "Mentions" },
  { value: "tasks", label: "Tasks" },
] as const

export type Show = (typeof shows)[number]["value"]

// Every kind of row, and the choice of Show it is under. A new kind goes here first.
export const kindShows = {
  sent_back: "returned",
  open_for_change: "changes",
  mark: "changes",
  change_request: "changes",
  checked_mark: "changes",
  phase: "review",
  thesis: "review",
  test_plan: "review",
  minutes: "review",
  mention: "mentions",
  task: "tasks",
} as const satisfies Record<string, Exclude<Show, "all">>

export type InboxKind = keyof typeof kindShows

// What the last column needs, for a row with something to press.
export type InboxAction =
  | { type: "done"; commentId: string }
  | {
      type: "status"
      projectId: string
      minutesId: string
      rowId: string
      status: ItemStatus
    }

export type InboxRow = {
  // Its own among all rows, and the same each time it is read.
  id: string
  kind: InboxKind
  // What must be done, and the page where it is done.
  what: string
  path: string
  // What was written about it.
  text?: string
  project: { id: string; name: string; code: string }
  from?: string
  since: Date
  // The day it is due, such as 2026-12-23.
  due?: string
  action?: InboxAction
}

// The choice in the address. A wrong one counts as All, and so does To review for
// someone who supervises nothing.
export function readShow(
  value: string | string[] | undefined,
  { supervises }: { supervises: boolean }
): Show {
  const wanted = Array.isArray(value) ? value[0] : value
  const found = shows.find((show) => show.value === wanted)?.value ?? "all"

  return found === "review" && !supervises ? "all" : found
}

export const isShownIn = ({ kind }: Pick<InboxRow, "kind">, show: Show) =>
  show === "all" || kindShows[kind] === show

// The day itself is not late. `today` is the day in UTC.
export const isPassed = ({ due }: Pick<InboxRow, "due">, today: string) =>
  due !== undefined && due < today

const DAY = 24 * 60 * 60 * 1000

// How long ago, under the date itself: from a week on in days, where timeAgo would say
// the date again.
export function agoText(since: Date, now: Date): string {
  const days = Math.floor((now.getTime() - since.getTime()) / DAY)

  return days < 7 ? timeAgo(since, now.getTime()) : `${days} days ago`
}

// Those whose date has passed first, the earliest date first. Then the others, the
// newest first.
export function inOrder(rows: readonly InboxRow[], today: string): InboxRow[] {
  const newestFirst = rows.toSorted(
    (one, other) =>
      other.since.getTime() - one.since.getTime() ||
      one.id.localeCompare(other.id)
  )

  const passed = newestFirst
    .filter((row) => isPassed(row, today))
    // Stable, so two of one day stay in that order.
    .toSorted((one, other) => one.due!.localeCompare(other.due!))

  return [...passed, ...newestFirst.filter((row) => !isPassed(row, today))]
}
