import type { ActionContext } from "@imhogen/engine/context"

import { inOrder, type InboxRow } from "@/lib/inbox"
import { dayOf } from "@/lib/project-calendar"
// The screens, whose names the mentions show.
import "@/lib/tools"

import { inboxPersonOf, type InboxSource } from "./inbox-person"
import { marksToCheck } from "./marks"
import { openMentions } from "./mentions"
import { meetingTasks, minutesToApprove } from "./minutes"
import { returnedPhases } from "./returned"
import { waitingReviews } from "./reviews"

// Where rows come from. How to add a kind is in docs/ACADEMY_STUDIOS/_.md, "Inbox".
const sources: InboxSource[] = [
  returnedPhases,
  marksToCheck,
  waitingReviews,
  minutesToApprove,
  openMentions,
  meetingTasks,
]

// Everything that waits for this person, from every project under way on which they hold
// a role now. Every page asks it for the number in the menu, so each source reads all
// projects together.
export async function readInbox({
  ctx,
  now = new Date(),
}: {
  ctx: ActionContext
  now?: Date
}): Promise<InboxRow[]> {
  const person = await inboxPersonOf(ctx)

  if (person.projects.length === 0) {
    return []
  }

  const rows = await Promise.all(sources.map((source) => source(person)))

  return inOrder(rows.flat(), dayOf(now))
}
