import type { Transaction } from "@imhogen/engine/audit"
import { notify } from "@imhogen/engine/notifications/notifications"

import type { NotificationKind } from "@/db/schema"
import { planPath } from "@/lib/plan-page"
import { PROJECTS_PATH } from "@/lib/project-paths"

import { membersOf } from "./workspace-people"

// Puts a line about a workspace's plan in the bell of each of these people, once. Members
// go to Plan. Whoever paid and has left goes to Your projects, as Plan is not theirs to
// open any more.
export async function tellOfPlan(
  transaction: Transaction,
  {
    workspaceId,
    personIds,
    ...told
  }: {
    workspaceId: string
    personIds: readonly string[]
    kind: NotificationKind
    title: string
    text?: string
  }
): Promise<void> {
  const members = new Set(await membersOf(transaction, workspaceId))
  const everyone = [...new Set(personIds)]

  const groups = [
    {
      personIds: everyone.filter((id) => members.has(id)),
      path: planPath(workspaceId),
    },
    {
      personIds: everyone.filter((id) => !members.has(id)),
      path: PROJECTS_PATH,
    },
  ]

  for (const group of groups) {
    if (group.personIds.length > 0) {
      await notify(transaction, { ...told, ...group })
    }
  }
}
