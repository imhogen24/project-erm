import type { Transaction } from "@imhogen/engine/audit"
import { and, eq, inArray, isNull, or } from "drizzle-orm"

import { notifications } from "@/db/schema"
import { SUPERVISORS_PATH, TEAMS_PATH } from "@/lib/groups"

// Marks the bell lines of contacts and staff about a project's replacement as
// read: it no longer waits for them. The team's and the supervisor's own lines open
// the Team page and are left alone.
export async function clearReplacementLines(
  transaction: Transaction,
  projectId: string
): Promise<void> {
  await transaction
    .update(notifications)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notifications.projectId, projectId),
        or(
          and(
            inArray(notifications.kind, [
              "replacement_asked",
              "replacement_reminder",
              "replacement_moved",
              "replacement_unanswered",
            ]),
            eq(notifications.path, SUPERVISORS_PATH)
          ),
          // Somebody must be chosen: the last one declined, or cannot supervise.
          and(
            inArray(notifications.kind, [
              "supervisor_declined",
              "supervisor_decided",
            ]),
            eq(notifications.path, TEAMS_PATH)
          )
        ),
        isNull(notifications.readAt)
      )
    )
}
