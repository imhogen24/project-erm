import type { Reader } from "@imhogen/engine/permissions"
import { and, count, eq, gte } from "drizzle-orm"

import { appFeedback } from "@/db/schema"
import { FEEDBACK_A_DAY } from "@/lib/app-feedback"
import { dayOf } from "@/lib/project-calendar"

// Whether this person sent as much as one may in the day of `now`, in UTC.
export async function hasSentEnough(
  database: Reader,
  personId: string,
  now: Date
): Promise<boolean> {
  const [sent] = await database
    .select({ count: count() })
    .from(appFeedback)
    .where(
      and(
        eq(appFeedback.personId, personId),
        gte(appFeedback.sentAt, new Date(`${dayOf(now)}T00:00:00Z`))
      )
    )

  return sent!.count >= FEEDBACK_A_DAY
}
